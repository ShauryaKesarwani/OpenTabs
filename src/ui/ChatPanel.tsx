import { useEffect, useRef, useState } from 'react';
import { maxMessageLength, maxMessages, type ChatMessage } from '../protocol/assistant';
import type { PublicProvider } from '../settings/provider';
import { requestAssistant } from './assistant-client';
import { MicrophoneInput } from './MicrophoneInput';
import { DemoFormControl } from './DemoFormControl';
import { SpeechOutput } from './SpeechOutput';

export function ChatPanel({ id, headingId, open, demo, close }: {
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
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const latestReply = messages.at(-1);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setLoadingProvider(true);
    void requestAssistant({ type: 'provider-info' }).then((reply) => {
      if (!current) return;
      const next = 'provider' in reply ? reply.provider : null;
      const destination = next ? JSON.stringify([next.baseUrl, next.model]) : '';
      if (context.current !== destination) {
        context.current = destination;
        setMessages([]);
        setDraft('');
      }
      setProvider(next);
      setError('error' in reply ? reply.error : '');
      setLoadingProvider(false);
    });
    return () => { current = false; };
  }, [open]);

  async function send() {
    const content = draft.trim();
    if (!provider || !content || pending) return;

    const history: ChatMessage[] = [...messages.slice(-(maxMessages - 2)), { role: 'user', content }];
    const destination = context.current;
    setPending(true);
    setError('');
    const reply = await requestAssistant({
      type: 'chat', baseUrl: provider.baseUrl, model: provider.model, messages: history,
    });
    if (context.current !== destination) {
      setPending(false);
      return;
    }
    if ('text' in reply) {
      setMessages([...history, { role: 'assistant', content: reply.text }]);
      setDraft('');
    } else {
      setError('error' in reply ? reply.error : 'Chat failed.');
    }
    setPending(false);
  }

  return (
    <section id={id} aria-labelledby={headingId} hidden={!open}
      className={`chat-panel ${demo ? 'demo-chat-panel' : ''} grid gap-3 rounded-2xl border border-slate-600 bg-slate-900 p-4 text-slate-100 shadow-xl`}>
      <header className="flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-semibold">OpenTabs</h2>
        <button type="button" className="chat-button" onClick={close}>Close</button>
      </header>
      {demo && <DemoFormControl />}
      {loadingProvider ? <p role="status">Loading settings…</p> : provider
        ? <p className="break-all text-xs text-slate-300">Provider: {provider.baseUrl} · {provider.model}</p>
        : <p>Open Settings from the OpenTabs toolbar menu to connect a provider.</p>}
      {messages.length > 0 && <ol role="log" aria-label="Chat messages" className="grid max-h-56 gap-2 overflow-auto">
        {messages.map((message, index) => <li key={index} className="rounded-lg bg-slate-800 p-2">
          <p className="text-xs font-semibold text-blue-200">{message.role === 'user' ? 'You' : 'Assistant'}</p>
          <p className="whitespace-pre-wrap wrap-anywhere">{message.content}</p>
        </li>)}
      </ol>}
      {open && !loadingProvider && provider?.tts.model && latestReply?.role === 'assistant' &&
        <SpeechOutput key={JSON.stringify([provider.tts, latestReply.content, messages.at(-2)?.content])}
          provider={provider.tts} text={latestReply.content} />}
      <form className="grid gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (event.nativeEvent.isTrusted) void send();
      }}>
        <label htmlFor={`${id}-draft`}>Message</label>
        <textarea id={`${id}-draft`} value={draft} rows={3} maxLength={maxMessageLength} disabled={pending}
          onChange={(event) => setDraft(event.target.value)}
          className="w-full resize-y rounded-lg border border-slate-600 bg-slate-950 p-2" />
        <button type="submit" className="chat-button justify-self-end"
          disabled={loadingProvider || !provider || !draft.trim() || pending}>Send</button>
        {pending && <p role="status">Waiting for reply…</p>}
        {error && <p role="alert">{error}</p>}
      </form>
      {open && <MicrophoneInput key={JSON.stringify(provider?.stt)} provider={loadingProvider ? null : provider?.stt ?? null}
        disabled={pending}
        onText={(text) => setDraft((previous) => [previous, text].filter(Boolean).join(' ').slice(0, maxMessageLength))} />}
    </section>
  );
}
