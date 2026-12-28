import { useEffect, useRef, useState } from 'react';
import { maxMessageLength, maxMessages, type ChatMessage } from '../protocol/assistant';
import type { PublicProvider } from '../settings/provider';
import { requestAssistant } from './assistant-client';
import { MicrophoneInput } from './MicrophoneInput';
import { DocumentButton } from './DocumentButton';
import { ModelBadges } from './ModelBadges';
import { ContextMeter } from './ContextMeter';
import type { ContextUsage } from '../providers/usage';
import { ChatHistory, historyRequest } from './ChatHistory';
import type { Chat } from '../agent/chats';
import { DemoFormControl } from './DemoFormControl';
import { SpeechOutput } from './SpeechOutput';
import { agentMessage, documentKey, newId } from './agent-client';
import { TaskProgress } from './TaskProgress';
import type { AgentRequest, Offer, Progress } from '../protocol/agent';

export function ChatPanel({ id, headingId, open, demo, close, view, openVersion }: {
  view?: 'new' | 'history';
  openVersion: number;
  id: string;
  headingId: string;
  open: boolean;
  demo: boolean;
  close: () => void;
}) {
  const [provider, setProvider] = useState<PublicProvider | null>(null);
  const context = useRef('');
  const [loadingProvider, setLoadingProvider] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [usage, setUsage] = useState<ContextUsage>();
  const chatId = useRef('');
  function reset(chat?: Chat) {
    setUsage(undefined);
    chatId.current = chat?.id ?? newId();
    setMessages(chat?.messages ?? []);
    setBrowserMode(false);
    setPermission(false);
    setError('');
    setNotice('');
    setDraft('');
    setOffer(null);
  }
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [browserMode, setBrowserMode] = useState(false);
  const [permission, setPermission] = useState(false);
  const [progress, setProgress] = useState<Progress>();
  const [offer, setOffer] = useState<Offer | null>(null);
  const active = useRef<{ taskId: string; history: ChatMessage[] } | undefined>(undefined);
  const memory = /^(?:\/remember|remember(?: that)?)\s+(.+)$/is.exec(draft.trim())?.[1];
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const latestReply = messages.at(-1);
  const lastRequest = messages.at(-2);
  const [showHistory, setShowHistory] = useState(false);
  useEffect(() => {
    if (active.current) return;
    if (view === 'new') reset();
    setShowHistory(view === 'history');
  }, [openVersion, view]);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setLoadingProvider(true);
    void requestAssistant({ type: 'provider-info' }).then((reply) => {
      if (!current) return;
      const next = 'provider' in reply ? reply.provider : null;
      const destination = next ? JSON.stringify([next.baseUrl, next.model]) : '';
      if (context.current !== destination) {
        stop();
        setPermission(false);
        setBrowserMode(false);
        context.current = destination;
        setUsage(undefined);
        chatId.current = newId();
        setMessages([]);
        setDraft('');
      }
      setProvider(next);
      setError('error' in reply ? reply.error : '');
      setLoadingProvider(false);
    });
    return () => { current = false; };
  }, [open]);

  useEffect(() => {
    setOffer(null);
    if (!open || loadingProvider || !provider || pending) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const { baseUrl, model } = provider;
    function check() {
      if (document.hidden) return;
      void agentMessage({ type: 'agent-offer', documentKey, baseUrl, model }).then(reply => {
        if (!current) return;
        const next = 'offer' in reply ? reply.offer : null;
        setOffer(next);
        clearTimeout(timer);
        if (next) timer = setTimeout(() => setOffer(null), next.expires - Date.now());
      });
    }
    check();
    document.addEventListener('visibilitychange', check);
    return () => {
      current = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [open, provider, loadingProvider, pending, openVersion]);

  function stop() {
    const task = active.current;
    if (!task) return;
    active.current = undefined;
    setProgress(undefined);
    setPending(false);
    setError('Stopped. Completed actions are left in place.');
    void agentMessage({ type: 'agent-stop', taskId: task.taskId, documentKey });
  }

  async function run(request: AgentRequest) {
    const task = active.current;
    if (!task) return;
    let reply = await agentMessage(request);
    while (active.current === task && 'turn' in reply) {
      if (reply.usage) setUsage(reply.usage);
      setProgress(reply);
      if (reply.prompt) return;
      reply = await agentMessage({ type: 'agent-next', documentKey, taskId: task.taskId, turn: reply.turn });
    }
    if (active.current !== task) return;
    active.current = undefined;
    setProgress(undefined);
    if ('text' in reply) {
      if (reply.usage) setUsage(reply.usage);
      const messages: ChatMessage[] = [...task.history, { role: 'assistant', content: reply.text }];
      setMessages(messages);
      if (reply.transferred) chatId.current = newId();
      else if (provider) void historyRequest(provider, { id: chatId.current, messages, updated: Date.now() })
        .then(reply => {
          if (reply?.error) setNotice(reply.error);
          else if (reply?.learned) setNotice('New local preferences to review in Settings → Memories.');
        })
        .catch(() => setNotice('Could not save chat history.'));
      setDraft('');
    } else {
      setError('error' in reply ? reply.error : 'Chat failed.');
    }
    setPending(false);
  }

  async function send(choice?: boolean) {
    const content = draft.trim();
    if (!content || pending || active.current) return;
    setError('');
    setNotice('');
    if (memory) {
      if (memory.length > 500) return setError('Keep saved memories to 500 characters or fewer.');
      setPending(true);
      const result = await agentMessage({ type: 'remember', text: memory });
      if ('text' in result) {
        setDraft('');
        setNotice(result.text);
      } else setError('error' in result ? result.error : 'Could not save memory.');
      setPending(false);
      return;
    }
    if (!provider) return;
    if (choice === undefined && !browserMode &&
        /(?:\b(page|website|tabs?|browser|search|find|click|navigate|scroll|upload|attach|fill|open|inspect|read this|resume|cv)\b|résumé)/i.test(content)) {
      setPermission(true);
      return;
    }
    setPermission(false);
    const history: ChatMessage[] = [...messages.slice(-(maxMessages - 2)), { role: 'user', content }];
    const taskId = newId();
    active.current = { taskId, history };
    setPending(true);
    await run({ type: 'agent-start', documentKey, taskId, chatId: chatId.current, browserMode: choice ?? browserMode,
      baseUrl: provider.baseUrl, model: provider.model, messages: history });
  }

  return (
    <section id={id} aria-labelledby={headingId} hidden={!open}
      className={`chat-panel ${demo ? 'demo-chat-panel' : ''} grid gap-3 rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-xl`}>
      <header className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold">OpenTabs</h2>
        <button type="button" className="chat-button" onClick={close}>Close</button>
      </header>
      {demo && <DemoFormControl />}
      {provider && open && !pending && !loadingProvider && <ChatHistory key={openVersion} provider={provider}
        reset={reset} showHistory={showHistory} consumed={() => setShowHistory(false)} />}
      {loadingProvider ? <p role="status">Loading settings…</p> : provider
        ? <div className="grid gap-1 text-xs text-slate-300">
          <p className="break-all">Provider: {provider.baseUrl} · {provider.model}</p>
          <ModelBadges compact url={provider.baseUrl} model={provider.chatMetadata ?? { id: provider.model }} />
          <ContextMeter provider={provider} usage={usage} />
          <p className="break-all">Speech models · STT: {provider.stt.model || 'Off'} · TTS: {provider.tts.model || 'Off'}</p>
        </div>
        : <p>Open Settings from the OpenTabs toolbar menu to connect a provider.</p>}
      {messages.length > 0 && <ol role="log" aria-label="Chat messages" className="grid max-h-56 gap-2 overflow-auto">
        {messages.map((message, index) => <li key={index} className="rounded-lg bg-slate-800 p-2">
          <p className="text-xs font-semibold text-blue-200">{message.role === 'user' ? 'You' : 'Assistant'}</p>
          <p className="whitespace-pre-wrap wrap-anywhere">{message.content}</p>
        </li>)}
      </ol>}
      {lastRequest?.role === 'user' && /^I (prefer|like|always use|usually use) /i.test(lastRequest.content)
        && lastRequest.content.length <= 500 && !pending && !draft && !notice &&
        <button className="chat-button" type="button" onClick={() => setDraft(`/remember ${lastRequest.content}`)}>
          Review preference for local memory
        </button>}
      {open && !loadingProvider && provider?.tts.model && latestReply?.role === 'assistant' &&
        <SpeechOutput key={JSON.stringify([provider.tts, latestReply.content, messages.at(-2)?.content])}
          provider={provider.tts} text={latestReply.content} />}
      {offer && provider && !pending && <div className="grid gap-2 rounded-lg bg-slate-800 p-3">
        <strong>Continue on this page?</strong>
        <p className="max-h-24 overflow-auto wrap-anywhere">{offer.goal}</p>
        <p className="text-xs">Resume shares this page, fields and up to 10 permitted recent tabs with the provider above. Actions need fresh approval.</p>
        <div className="flex gap-2">
          <button type="button" className="chat-button" onClick={event => {
            if (!event.nativeEvent.isTrusted || active.current) return;
            const { taskId, chatId: conversation, messages: history } = offer;
            chatId.current = conversation;
            active.current = { taskId, history };
            setMessages(history);
            setDraft('');
            setPermission(false);
            setBrowserMode(false);
            setPending(true);
            setError('');
            setNotice('');
            void run({ type: 'agent-resume', documentKey, taskId, baseUrl: provider.baseUrl, model: provider.model });
          }}>Resume</button>
          <button type="button" className="chat-button" onClick={event => {
            if (!event.nativeEvent.isTrusted) return;
            setOffer(null);
            void agentMessage({ type: 'agent-discard', documentKey, taskId: offer.taskId });
          }}>Discard</button>
        </div>
      </div>}
      {provider && <label className="text-xs text-slate-300">
        <input type="checkbox" disabled={pending} checked={browserMode}
          onChange={(event) => { setPermission(false); setBrowserMode(event.target.checked); }} /> Browser tools · share page content and up to 10 recent tab titles/sites; more on lookup
      </label>}
      {permission && provider && !pending && <div className="grid gap-2 rounded-lg bg-slate-800 p-3"
        ref={node => { node?.scrollIntoView({ block: 'nearest' }); }}>
        <p>Share page content and fields with {provider.baseUrl} for this task? Includes up to 10 permitted recent tab titles and sites, more on lookup.</p>
        <div className="flex gap-2">
          <button className="chat-button" onClick={() => void send(true)}>Allow once</button>
          <button className="chat-button" onClick={() => void send(false)}>Chat only</button>
        </div>
      </div>}
      {pending && active.current && <TaskProgress key={progress?.turn} progress={progress} stop={stop}
        answer={(answer) => {
          if (!active.current || !progress?.prompt) return;
          if (progress.prompt.kind === 'question') {
            active.current.history = [...active.current.history.slice(-(maxMessages - 3)),
              { role: 'assistant', content: progress.prompt.text }, { role: 'user', content: answer }];
          }
          setProgress({ ...progress, prompt: undefined });
          void run({ type: 'agent-next', documentKey, taskId: active.current.taskId, turn: progress.turn, answer });
        }} />}
      <form className="grid gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (event.nativeEvent.isTrusted) void send();
      }}>
        <label htmlFor={`${id}-draft`}>Message</label>
        {notice && <p role="status" className="text-emerald-300">{notice}</p>}
        <textarea id={`${id}-draft`} value={draft} rows={3} maxLength={maxMessageLength} disabled={pending}
          placeholder="Message or /remember a fact"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.isTrusted) {
              event.preventDefault();
              if (!event.repeat && !loadingProvider) void send();
            }
          }}
          onChange={(event) => { setPermission(false); setDraft(event.target.value); }}
          className="w-full resize-y rounded-lg border border-slate-600 bg-slate-950 p-2" />
        <button type="submit" className="chat-button justify-self-end"
          disabled={loadingProvider || (!provider && !memory) || !draft.trim() || pending}>{memory ? 'Save locally' : 'Send'}</button>
        {error && <p role="alert">{error}</p>}
      </form>
      {open && <DocumentButton />}
      {open && <MicrophoneInput key={JSON.stringify(provider?.stt)} provider={loadingProvider ? null : provider?.stt ?? null}
        disabled={pending}
        onText={(text) => setDraft((previous) => [previous, text].filter(Boolean).join(' ').slice(0, maxMessageLength))} />}
    </section>
  );
}
