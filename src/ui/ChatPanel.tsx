import { browser } from 'wxt/browser';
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
  function track(open: boolean) {
    void browser.runtime.sendMessage({ type: 'panel-state', open, chatId: chatId.current || null }).catch(() => {});
  }
  function reset(chat?: Chat) {
    setUsage(undefined);
    chatId.current = chat?.id ?? newId();
    const transcript = chat?.messages ?? [];
    setMessages(transcript);
    setNotice('');
    track(true);

    setError('');
    setDraft('');
    setOffer(null);
  }
  const [draft, setDraft] = useState('');
  const [listening, setListening] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [pending, setPending] = useState(false);
  const [browserMode, setBrowserMode] = useState(true);
  const [progress, setProgress] = useState<Progress>();
  const [offer, setOffer] = useState<Offer | null>(null);
  const active = useRef<{ taskId: string; history: ChatMessage[] } | undefined>(undefined);
  useEffect(() => {
    const update: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender) => {
      if (sender.id !== browser.runtime.id || sender.tab || message?.type !== 'agent-progress' ||
          message.documentKey !== documentKey || message.taskId !== active.current?.taskId ||
          typeof message.status !== 'string' || typeof message.turn !== 'string' || !Array.isArray(message.todos)) return;
      setProgress(previous => previous?.prompt ? previous :
        { status: message.status, turn: message.turn, todos: message.todos });
    };
    browser.runtime.onMessage.addListener(update);
    return () => browser.runtime.onMessage.removeListener(update);
  }, []);
  const memory = /^(?:\/remember|remember(?: that)?)\s+(.+)$/is.exec(draft.trim())?.[1];
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reminder, setReminder] = useState('');
  useEffect(() => {
    if (!open) return;
    const check = () => {
      void browser.runtime.sendMessage({ type: 'reminder-notice', dismiss: false })
        .then(text => setReminder(typeof text === 'string' ? text : '')).catch(() => {});
    };
    check();
    const refresh = (changes: Record<string, unknown>) => { if ('reminderNotice' in changes) check(); };
    browser.storage.local.onChanged.addListener(refresh);
    return () => browser.storage.local.onChanged.removeListener(refresh);
  }, [open, openVersion]);
  const latestReply = messages.at(-1);
  const lastRequest = messages.at(-2);
  const [showHistory, setShowHistory] = useState(false);
  useEffect(() => {
    if (open && !loadingProvider && !pending && view !== 'history' && !listening) {
      editor.current?.focus({ preventScroll: true });
    }
  }, [open, loadingProvider, openVersion, listening]);
  useEffect(() => {
    if (active.current) return;
    if (view === 'new') reset();
    setShowHistory(view === 'history');
  }, [openVersion, view]);

  useEffect(() => {
    if (!open) {
      if (context.current) track(false);
      return;
    }
    let current = true;
    setLoadingProvider(true);
    void Promise.all([requestAssistant({ type: 'provider-info' }),
      browser.storage.local.get('chatOnly').catch(() => ({ chatOnly: true }))]).then(async ([reply, mode]) => {
      if (!current) return;
      setBrowserMode(mode.chatOnly !== true);
      const next = 'provider' in reply ? reply.provider : null;
      const destination = next ? JSON.stringify([next.baseUrl, next.model]) : '';
      if (context.current !== destination) {
        stop();
        const saved = next && view !== 'new' ? await historyRequest(next, 'current').catch(() => undefined) : undefined;
        if (!current) return;
        context.current = destination;
        setUsage(undefined);
        reset(saved?.chats?.[0]);
      } else {
        track(true);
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
    function check(attempt = 0) {
      if (document.hidden) return;
      void agentMessage({ type: 'agent-offer', documentKey, baseUrl, model }).then(reply => {
        if (!current) return;
        const next = 'offer' in reply ? reply.offer : null;
        if (next?.auto && browserMode && !active.current && !document.hidden) {
          resume(next);
          return;
        }
        setOffer(next);
        clearTimeout(timer);
        if (next) timer = setTimeout(() => setOffer(null), next.expires - Date.now());
        else if (attempt < 3 && (messages.at(-1)?.role === 'user' || 'error' in reply)) {
          timer = setTimeout(() => check(attempt + 1), 300 * (attempt + 1));
        }
      });
    }
    check();
    const recheck = () => check();
    document.addEventListener('visibilitychange', recheck);
    return () => {
      current = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [open, provider, loadingProvider, pending, openVersion]);

  function resume(offer: Offer) {
    if (!provider || active.current) return;
    const { taskId, chatId: conversation, messages: history } = offer;
    chatId.current = conversation;
    active.current = { taskId, history };
    setMessages(history);
    track(true);
    setDraft('');
    setPending(true);
    setError('');
    setNotice('');
    void run({ type: 'agent-resume', documentKey, taskId, baseUrl: provider.baseUrl, model: provider.model });
  }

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
    const reply = await agentMessage(request, () => active.current === task);
    if (active.current === task && 'turn' in reply) {
      if (reply.usage) setUsage(reply.usage);
      setProgress(reply);
      return;
    }
    if (active.current !== task) return;
    active.current = undefined;
    setProgress(undefined);
    if ('text' in reply) {
      if (reply.usage) setUsage(reply.usage);
      const messages: ChatMessage[] = [...task.history, { role: 'assistant', content: reply.text }];
      setMessages(messages);
      if (reply.transferred) chatId.current = newId();
      if (reply.notice) setNotice(reply.notice);
      setDraft('');
    } else {
      setError('error' in reply ? reply.error : 'Chat failed.');
    }
    setPending(false);
  }

  async function send(voice?: string) {
    const content = (voice ?? draft).trim();
    if (!content || pending || active.current) return;
    setError('');
    setNotice('');
    if (!voice && memory) {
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
    const history: ChatMessage[] = [...messages.slice(-(maxMessages - 2)), { role: 'user', content }];
    const taskId = newId();
    active.current = { taskId, history };
    setPending(true);
    await run({ type: 'agent-start', documentKey, taskId, chatId: chatId.current, browserMode,
      baseUrl: provider.baseUrl, model: provider.model, messages: history });
  }

  return (
    <section id={id} aria-labelledby={headingId} hidden={!open} data-listening={listening} data-working={pending}
      className={`chat-panel ${demo ? 'demo-chat-panel' : ''} grid gap-3 rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-xl`}>
      <header className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold">OpenTabs</h2>
        <div className="flex gap-2">
          <button type="button" className="chat-button" onClick={event => {
            if (event.nativeEvent.isTrusted) void browser.runtime.sendMessage({ type: 'assistant-settings' });
          }}>Settings</button>
          <button type="button" className="chat-button" onClick={close}>Close</button>
        </div>
      </header>
      {reminder && !pending && <div role="status" className="flex items-center justify-between gap-2 text-sm">
        <span className="wrap-anywhere">{reminder}</span>
        <button className="chat-button" onClick={() => {
          setReminder('');
          void browser.runtime.sendMessage({ type: 'reminder-notice', dismiss: true });
        }}>Dismiss</button>
      </div>}
      {demo && <DemoFormControl />}
      {provider && open && !pending && !loadingProvider && <ChatHistory key={openVersion} provider={provider}
        reset={reset} showHistory={showHistory} consumed={() => setShowHistory(false)} />}
      {loadingProvider ? <p role="status">Loading settings…</p> : provider
        ? <details className="text-xs text-slate-300">
          <summary className="cursor-pointer">{provider.model} · {new URL(provider.baseUrl).hostname}</summary>
          <p className="break-all">Provider: {provider.baseUrl} · {provider.model}</p>
          <ModelBadges compact url={provider.baseUrl} model={provider.chatMetadata ?? { id: provider.model }} />
          <ContextMeter provider={provider} usage={usage} />
          <p className="break-all">Speech models · STT: {provider.stt.model || 'Off'} · TTS: {provider.tts.model || 'Off'}</p>
        </details>
        : <p>Open Settings from the OpenTabs toolbar menu to connect a provider.</p>}
      {messages.length > 0 && <ol role="log" aria-label="Chat messages" className="grid max-h-56 gap-2 overflow-auto"
        ref={node => { if (node) node.scrollTop = node.scrollHeight; }}>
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
        <strong>{offer.redirected ? `Destination changed. Continue on ${location.origin}?` : 'Continue on this page?'}</strong>
        <p className="max-h-24 overflow-auto wrap-anywhere">{offer.goal}</p>
        <p className="text-xs">Resume shares this page and up to 10 permitted recent tabs with the provider above.</p>
        <div className="flex gap-2">
          <button type="button" className="chat-button" onClick={event => {
            if (!event.nativeEvent.isTrusted || active.current) return;
            resume(offer);
          }}>Resume</button>
          <button type="button" className="chat-button" onClick={event => {
            if (!event.nativeEvent.isTrusted) return;
            setOffer(null);
            void agentMessage({ type: 'agent-discard', documentKey, taskId: offer.taskId });
          }}>Discard</button>
        </div>
      </div>}
      {provider && <div className="flex items-center gap-2 text-xs text-slate-300">
        <span>{browserMode ? 'Send includes this page and up to 10 permitted recent tabs. More on lookup.' : 'Page and tab tools off.'}</span>
        <button type="button" className="chat-button shrink-0" disabled={pending || loadingProvider}
          onClick={() => {
            setBrowserMode(!browserMode);
            void browser.storage.local.set({ chatOnly: browserMode })
              .catch(() => setError('Could not save this mode for future pages.'));
          }}>{browserMode ? 'Chat only' : 'Use browser'}</button>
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
        <textarea ref={editor} id={`${id}-draft`} value={draft} rows={2} maxLength={maxMessageLength} disabled={pending}
          placeholder="Message or /remember a fact"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.isTrusted) {
              event.preventDefault();
              if (!event.repeat && !loadingProvider) void send();
            }
          }}
          onChange={(event) => { setDraft(event.target.value); }}
          className="w-full resize-y rounded-lg border border-slate-600 bg-slate-950 p-2" />
        <button type="submit" className="chat-button justify-self-end"
          disabled={loadingProvider || (!provider && !memory) || !draft.trim() || pending}>{memory ? 'Save locally' : browserMode ? 'Send with page' : 'Send'}</button>
        {error && <p role="alert">{error}</p>}
      </form>
      {open && <DocumentButton />}
      {open && <MicrophoneInput key={JSON.stringify(provider?.stt)} provider={loadingProvider ? null : provider?.stt ?? null}
        onRecording={setListening}
        mode={browserMode ? 'Send with page' : 'Chat only'}
        onSend={text => {
          if (active.current || draft.trim() || !provider || text.length > maxMessageLength) {
            setDraft(previous => [previous, text].filter(Boolean).join(' ').slice(0, maxMessageLength));
          } else {
            setDraft(text);
            void send(text);
          }
        }}
        disabled={pending}
        onText={(text) => setDraft((previous) => [previous, text].filter(Boolean).join(' ').slice(0, maxMessageLength))} />}
    </section>
  );
}
