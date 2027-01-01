import { browser } from 'wxt/browser';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { maxMessageLength, maxMessages, type ChatMessage } from '../protocol/assistant';
import type { PublicProvider } from '../settings/provider';
import { requestAssistant } from './assistant-client';
import { Blob } from './Blob';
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
import { CloseIcon, HistoryIcon, KeyboardIcon, MicIcon, PageIcon, PlusIcon, SendIcon, SettingsIcon, StopIcon } from './icons';
import { BlobMenu } from './BlobMenu';
import { useDrag } from './useDrag';
import { speak } from './speaker';
import { getSpeakReplies } from '../settings/preferences';
import { moodFor, type Mood } from './mood';
import { useRecorder } from './useRecorder';

export function ChatPanel({ hide, id, open, setOpen, demo, view, openVersion, restored, character }: {
  hide: () => void;
  view?: 'new' | 'history';
  openVersion: number;
  id: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  demo: boolean;
  restored: boolean;
  character: RefObject<HTMLButtonElement | null>;
}) {
  const [provider, setProvider] = useState<PublicProvider | null>(null);
  const context = useRef('');
  const [revision, setRevision] = useState(0);
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDrag(root, character);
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
  const editor = useRef<HTMLTextAreaElement>(null);
  const [pending, setPending] = useState(false);
  const [browserMode, setBrowserMode] = useState(true);
  const [progress, setProgress] = useState<Progress>();
  const [offer, setOffer] = useState<Offer | null>(null);
  const thinking = useRef<ReturnType<typeof setTimeout>>(undefined);
  const active = useRef<{ taskId: string; history: ChatMessage[] } | undefined>(undefined);
  useEffect(() => {
    const update: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender) => {
      if (sender.id !== browser.runtime.id || sender.tab || message?.type !== 'agent-progress' ||
          message.documentKey !== documentKey || message.taskId !== active.current?.taskId ||
          typeof message.status !== 'string' || typeof message.turn !== 'string' || !Array.isArray(message.todos)) return;
      setProgress(previous => previous?.prompt ? previous :
        { status: message.status, turn: message.turn, todos: message.todos,
          ...(typeof message.tool === 'string' && { tool: message.tool }), ...(typeof message.label === 'string' && { label: message.label }) });
      // The step itself is short. What follows is the model deciding what to do next.
      clearTimeout(thinking.current);
      thinking.current = setTimeout(() => setProgress(now => now?.prompt || !now ? now : { ...now, tool: undefined, label: undefined }), 1300);
    };
    browser.runtime.onMessage.addListener(update);
    return () => browser.runtime.onMessage.removeListener(update);
  }, []);
  const question = useRef(false);
  question.current = pending && progress?.prompt?.kind === 'question';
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
  // Voice first. Without a transcription model, on http pages and for restored panels it is a chat.
  const [mode, setMode] = useState<'voice' | 'chat'>('chat');
  const recorder = useRecorder(loadingProvider ? null : provider?.stt ?? null, text => {
    if (active.current) {
      // The task asked something. Approvals still need a click.
      if (question.current) reply(text.slice(0, 1000));
    } else if (draft.trim() || text.length > maxMessageLength) {
      converse(false);
      setDraft(previous => [previous, text].filter(Boolean).join(' ').slice(0, maxMessageLength));
      setMode('chat');
    } else void send(text);
  });
  // A spoken conversation: listen, answer aloud, listen again, until the user stops it or types.
  const talking = useRef(false);
  const [conversation, setConversation] = useState(false);
  const speech = useRef<AbortController>(undefined);
  const [speaking, setSpeaking] = useState(false);
  const heard = useRef(false);
  const shown = useRef(open);
  shown.current = open;
  function converse(on: boolean) {
    talking.current = on;
    setConversation(on);
    if (!on && active.current) void agentMessage({ type: 'agent-quiet', taskId: active.current.taskId, documentKey });
  }
  async function listen(followUp = false) {
    // A page the task opened has not been given the microphone by the user. Never ask on its behalf.
    if (followUp && !heard.current && (await navigator.permissions.query({ name: 'microphone' }).catch(() => undefined))?.state !== 'granted') return;
    if (followUp && (!talking.current || !shown.current)) return;
    heard.current = true;
    await recorder.start(followUp);
  }
  async function say(text: string) {
    const replies = await getSpeakReplies().catch(() => 'never');
    if (!provider || replies === 'never' || (replies === 'voice' && !talking.current) || !shown.current) return;
    speech.current?.abort();
    const { signal } = speech.current = new AbortController();
    setSpeaking(true);
    try { await speak(text, provider.tts, signal); }
    catch (error) { if (!signal.aborted) setNotice(error instanceof Error ? error.message : 'Could not read the reply aloud.'); }
    if (speech.current.signal === signal) setSpeaking(false);
  }
  function hush() {
    speech.current?.abort();
    setSpeaking(false);
  }
  // Speak first and listen after, so the microphone never hears the reply.
  async function takeTurns(text: string) {
    const task = active.current;
    await say(text);
    if (talking.current && active.current === task && !speech.current?.signal.aborted) await listen(true);
  }
  useEffect(() => () => speech.current?.abort(), []);

  const skipVoice = useRef(false);
  const greeted = useRef(0);
  const explicit = useRef(false);
  useEffect(() => {
    if (!open || loadingProvider || greeted.current === openVersion) return;
    greeted.current = openVersion;
    // Only an explicit open may start the microphone.
    const wantsChat = !explicit.current && (restored || view);
    if (wantsChat || skipVoice.current || active.current || !recorder.available || demo) {
      skipVoice.current = false;
      return setMode('chat');
    }
    void browser.storage.local.get('startWith').catch(() => ({ startWith: undefined })).then(({ startWith }) => {
      if (startWith === 'chat' || active.current) return;
      setMode('voice');
      converse(true);
      void listen();
    });
  }, [open, loadingProvider, openVersion]);
  useEffect(() => {
    if (!open) {
      hush();
      if (talking.current) converse(false);
      // Opening it again by hand is a fresh start.
      if (greeted.current) { greeted.current = -1; explicit.current = true; }
      return recorder.stop(false);
    }
    if (loadingProvider || pending || view === 'history') return;
    (mode === 'voice' ? character.current : editor.current)?.focus({ preventScroll: true });
  }, [open, loadingProvider, openVersion, mode, pending]);
  const [flash, setFlash] = useState<Mood>();
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(undefined), 2600);
    return () => clearTimeout(timer);
  }, [flash]);

  function pause() {
    converse(false);
    hush();
    recorder.stop(false);
    recorder.clearError();
  }
  function type(text = '') {
    pause();
    recorder.stop(false);
    recorder.clearError();
    if (text) setDraft(previous => previous + text);
    setMode('chat');
  }
  function talk() {
    setError('');
    setNotice('');
    setShowHistory(false);
    setMode('voice');
    hush();
    converse(true);
    void listen();
  }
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
      const destination = next?.baseUrl ?? '';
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
  }, [open, revision]);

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
        if (next?.running && !active.current) {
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
    if (offer.voice && recorder.available) { setMode('voice'); talking.current = true; setConversation(true); }
    setMessages(history);
    track(true);
    setDraft('');
    setPending(true);
    setError('');
    setNotice('');
    // A task that survived the page change only needs a new listener. A paused one starts here.
    void run(offer.running ? { type: 'agent-attach', documentKey, taskId }
      : { type: 'agent-resume', documentKey, taskId, baseUrl: provider.baseUrl, model: provider.model });
  }

  function stop() {
    const task = active.current;
    if (!task) return;
    active.current = undefined;
    converse(false);
    hush();
    recorder.stop(false);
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
      if (reply.prompt?.kind === 'question' && talking.current) void takeTurns(reply.prompt.text);
      return;
    }
    if (active.current !== task) return;
    active.current = undefined;
    setProgress(undefined);
    clearTimeout(thinking.current);
    setFlash('text' in reply ? 'happy' : 'sad');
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
    if ('text' in reply && !reply.transferred) void takeTurns(reply.text);
    else if (talking.current && !('text' in reply)) void listen(true);
    else converse(false);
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
      baseUrl: provider.baseUrl, model: provider.model, messages: history, ...(talking.current && { voice: true }) });
  }

  const listening = recorder.state === 'listening' || recorder.state === 'starting';
  const mood: Mood = speaking ? 'speaking' : pending ? listening ? 'listening' : progress?.prompt ? 'waiting' : moodFor(progress?.tool)
    : listening ? 'listening' : recorder.state === 'transcribing' ? 'thinking' : flash ?? (offer && open ? 'waiting' : 'idle');
  const voice = open && mode === 'voice' && !pending;
  const headingId = `${id}-title`;
  const problem = error || recorder.error;

  const progressView = pending && active.current && <TaskProgress key={progress?.prompt && progress.turn} progress={progress} stop={stop}
    goal={active.current.history.at(-1)?.content}
    listening={listening} text={conversation ? () => type() : undefined}
    answer={answer => { hush(); recorder.stop(false); reply(answer); }} />;
  function reply(answer: string) {
      if (!active.current || !progress?.prompt) return;
      if (progress.prompt.kind === 'question') {
        active.current.history = [...active.current.history.slice(-(maxMessages - 3)),
          { role: 'assistant', content: progress.prompt.text }, { role: 'user', content: answer }];
      }
      setProgress({ ...progress, prompt: undefined, tool: undefined });
      void run({ type: 'agent-next', documentKey, taskId: active.current.taskId, turn: progress.turn, answer });
  }

  function press() {
    if (!open) return setOpen(true);
    // Also while a task waits for a spoken answer.
    if (recorder.state === 'listening') return recorder.stop(true);
    if (speaking) return talk();
    if (!voice) return setOpen(false);
    if (recorder.state === 'idle') talk();
  }

  function pick(item: 'new' | 'history' | 'settings' | 'hide') {
    setMenu(false);
    if (item === 'settings') return void browser.runtime.sendMessage({ type: 'assistant-settings' });
    if (item === 'hide') { pause(); return hide(); }
    pause();
    skipVoice.current = !open;
    setMode('chat');
    if (item === 'new') reset();
    setShowHistory(item === 'history');
    setOpen(true);
  }

  return <div ref={root} className="assistant" data-mode={!open ? 'closed' : pending ? 'working' : mode} data-mood={mood}
    onKeyDown={event => {
      if (!open || !event.nativeEvent.isTrusted) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      } else if (voice && event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        // Start typing and it becomes a chat. The first letter is kept.
        event.preventDefault();
        type(event.key);
      }
    }}>
    <div className="voice-card" role="group" aria-label="Voice" hidden={!voice}>
      <div className="voice-text floating">
        {latestReply?.role === 'assistant' && !problem && <p className="reply">{latestReply.content}</p>}
        {recorder.state === 'transcribing' ? <p role="status">Got it…</p>
          : listening ? <p role="status">{recorder.state === 'starting' ? 'One moment…' : 'I’m listening'}</p>
          : speaking ? <p role="status">Speaking. Tap to interrupt</p>
          : problem ? <p role="alert">{problem}</p>
          : <p role="status">Tap to talk</p>}
        {listening && provider && !messages.length && <p className="quiet">Pause to send. Transcribed by {new URL(provider.stt.baseUrl).hostname}</p>}
        {notice && <p className="quiet">{notice}</p>}
      </div>
      <div className="voice-actions">
        {conversation && (listening || speaking) ? <button type="button" className="button" onClick={pause}><StopIcon />Stop</button>
          : <button type="button" className="button" disabled={recorder.state !== 'idle'} onClick={talk}><MicIcon />Talk</button>}
        <button type="button" className="button" aria-label="Type instead" onClick={() => type()}><KeyboardIcon />Type</button>
        <button type="button" className="icon-button" aria-label="Close voice" title="Close" onClick={() => setOpen(false)}><CloseIcon /></button>
      </div>
    </div>
    <section id={id} aria-labelledby={headingId} hidden={!open || voice} data-working={pending}
      className={`chat-panel ${demo ? 'demo-chat-panel' : ''}`}>
      <header>
        <h2 id={headingId}>OpenTabs</h2>
        <button type="button" className="icon-button" aria-label="New chat" title="New chat" disabled={pending}
          onClick={() => { setShowHistory(false); reset(); }}><PlusIcon /></button>
        <button type="button" className="icon-button" aria-label="History" title="History" aria-expanded={showHistory} disabled={pending || !provider}
          onClick={() => setShowHistory(!showHistory)}><HistoryIcon /></button>
        <button type="button" className="icon-button" aria-label="Settings" title="Settings" onClick={event => {
          if (event.nativeEvent.isTrusted) void browser.runtime.sendMessage({ type: 'assistant-settings' });
        }}><SettingsIcon /></button>
        <button type="button" className="icon-button" aria-label="Close" title="Close" onClick={() => setOpen(false)}><CloseIcon /></button>
      </header>
      {progressView}
      {!pending && <>
        {reminder && <div role="status" className="note">
          <span>{reminder}</span>
          <button type="button" className="button" onClick={() => {
            setReminder('');
            void browser.runtime.sendMessage({ type: 'reminder-notice', dismiss: true });
          }}>Dismiss</button>
        </div>}
        {demo && <DemoFormControl />}
        {loadingProvider && <p role="status" className="quiet">Loading settings…</p>}
        {!loadingProvider && !provider && <div className="note">
          <span>Connect an AI provider to get started.</span>
          <button type="button" className="button primary" onClick={event => {
            if (event.nativeEvent.isTrusted) void browser.runtime.sendMessage({ type: 'assistant-settings' });
          }}>Set up</button>
        </div>}
        {provider && open && !loadingProvider && showHistory && <ChatHistory key={openVersion} provider={provider}
          choose={chat => { reset(chat); setShowHistory(false); }} />}
        {messages.length > 0 && !showHistory && <ol role="log" aria-label="Chat messages"
          ref={node => { if (node) node.scrollTop = node.scrollHeight; }}>
          {messages.map((message, index) => <li key={index} data-role={message.role}>
            <span className="sr-only">{message.role === 'user' ? 'You' : 'Assistant'}</span>
            <p>{message.content}</p>
          </li>)}
        </ol>}
        {provider && !loadingProvider && !messages.length && !showHistory && !demo &&
          <p className="hello">What should we do on this page?</p>}
        {lastRequest?.role === 'user' && /^I (prefer|like|always use|usually use) /i.test(lastRequest.content)
          && lastRequest.content.length <= 500 && !draft && !notice &&
          <button className="button" type="button" onClick={() => setDraft(`/remember ${lastRequest.content}`)}>
            Remember this preference
          </button>}
        {open && !loadingProvider && provider?.tts.model && latestReply?.role === 'assistant' && !showHistory &&
          <SpeechOutput key={JSON.stringify([provider.tts, latestReply.content, messages.at(-2)?.content])}
            provider={provider.tts} text={latestReply.content} />}
        {offer && provider && <div className="note offer">
          <p className="asks">Unfinished task</p>
          <strong>{offer.redirected ? `Destination changed. Continue on ${location.origin}?` : 'Continue on this page?'}</strong>
          <p>{offer.goal}</p>
          <p className="quiet">Resume shares this page and up to nine other permitted, recently used tabs with {new URL(provider.baseUrl).hostname}.</p>
          <div className="choices">
            <button type="button" className="button primary" onClick={event => {
              if (!event.nativeEvent.isTrusted || active.current) return;
              resume(offer);
            }}>Resume</button>
            <button type="button" className="button" onClick={event => {
              if (!event.nativeEvent.isTrusted) return;
              setOffer(null);
              void agentMessage({ type: 'agent-discard', documentKey, taskId: offer.taskId });
            }}>Discard</button>
          </div>
        </div>}
        {notice && <p role="status" className="good">{notice}</p>}
        {problem && <p role="alert">{problem}</p>}
        <form onSubmit={event => {
          event.preventDefault();
          if (event.nativeEvent.isTrusted) void send();
        }}>
          <label className="sr-only" htmlFor={`${id}-draft`}>Message</label>
          <textarea ref={editor} id={`${id}-draft`} value={draft} rows={1} maxLength={maxMessageLength}
            placeholder={messages.length ? 'Reply' : 'Ask, or tell me what to do'}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.nativeEvent.isTrusted) {
                event.preventDefault();
                if (!event.repeat && !loadingProvider) void send();
              }
            }}
            onChange={event => setDraft(event.target.value)} />
          <div className="tools">
            {open && <DocumentButton onError={setError} />}
            {provider && <button type="button" className="switch" aria-pressed={browserMode} disabled={loadingProvider}
              title={browserMode ? `Sends this page and up to nine other permitted, recently used tabs to ${new URL(provider.baseUrl).hostname}` : 'Page and tab tools are off'}
              onClick={() => {
                setBrowserMode(!browserMode);
                void browser.storage.local.set({ chatOnly: browserMode })
                  .catch(() => setError('Could not save this mode for future pages.'));
              }}><PageIcon />{browserMode ? 'Page on' : 'Page off'}</button>}
            <span className="spring" />
            <button type="button" className="icon-button" aria-label="Talk" title={recorder.available ? 'Talk' : 'Set a transcription model in Settings to talk'}
              onClick={event => {
                if (!event.nativeEvent.isTrusted) return;
                if (recorder.available) talk();
                else setError(provider?.stt.model ? 'The microphone needs a secure (https) page.' : 'Choose a transcription model in Settings → Voice to talk.');
              }}><MicIcon /></button>
            <button type="submit" className="send" aria-label={memory ? 'Save locally' : browserMode ? 'Send with page' : 'Send'}
              disabled={loadingProvider || (!provider && !memory) || !draft.trim()}><SendIcon /></button>
          </div>
        </form>
        {provider && !loadingProvider && <details>
          <summary>{provider.model}</summary>
          <p>{new URL(provider.baseUrl).hostname} · voice in: {provider.stt.model || 'off'} · voice out: {provider.tts.model || 'off'}</p>
          <ModelBadges compact url={provider.baseUrl} model={provider.chatMetadata ?? { id: provider.model }} />
          <ContextMeter provider={provider} usage={usage} />
        </details>}
      </>}
    </section>
    {menu && <BlobMenu busy={pending} close={() => { setMenu(false); character.current?.focus({ preventScroll: true }); }}
      pick={pick} changed={() => setRevision(value => value + 1)} />}
    <button ref={character} className="character" type="button" aria-haspopup="menu"
      onContextMenu={event => { event.preventDefault(); setMenu(!menu); }}
      aria-label={!open ? 'Open OpenTabs panel' : recorder.state === 'listening' ? 'Send now' : speaking ? 'Interrupt' : !voice ? 'Close OpenTabs panel' : 'Talk to OpenTabs'}
      aria-controls={id} aria-expanded={open} onClick={press}>
      <Blob mood={mood} voice={voice} bands={recorder.bands} />
    </button>
  </div>;
}
