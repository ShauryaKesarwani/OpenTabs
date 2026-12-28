import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { Chat } from '../agent/chats';
import type { PublicProvider } from '../settings/provider';

export async function historyRequest({ baseUrl, model }: PublicProvider, change: string) {
  const send = () => browser.runtime.sendMessage({ type: 'chat-history', baseUrl, model, change });
  let reply = await send().catch(() => undefined);
  if (!reply && (change === 'list' || change === 'current')) reply = await send().catch(() => undefined);
  return reply ?? { error: 'OpenTabs did not respond. Refresh this tab to reconnect after an extension update.' };
}

export function ChatHistory({ provider, reset, showHistory, consumed }: {
  provider: PublicProvider; reset: (chat?: Chat) => void; showHistory: boolean; consumed: () => void;
}) {
  const [chats, setChats] = useState<Chat[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (showHistory) { consumed(); void load(); }
  }, [showHistory]);
  async function load(id?: string) {
    setError('');
    try {
      const reply = await historyRequest(provider, id ?? 'list');
      if (reply?.error) return setError(reply.error);
      if (id) setChats(items => items?.filter(item => item.id !== id));
      else setChats(reply.chats);
    } catch { setError('Could not connect to OpenTabs. Refresh this tab and try History again.'); }
  }
  return <div className="text-xs">
    <div className="flex gap-2">
      <button className="chat-button" onClick={() => { setError(''); setChats(undefined); reset(); }}>+ New chat</button>
      <button className="chat-button" aria-expanded={!!chats}
        onClick={() => chats ? setChats(undefined) : void load()}>History</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {chats && <div className="mt-2 max-h-44 overflow-auto">
      <p>This browser session · {provider.model}. Reopening a chat restores messages only.</p>
      {!chats.length && <p>No recent chats. History is specific to this provider and model and clears on browser restart.</p>}
      {chats.map(chat => <div key={chat.id} className="flex gap-2 border-b border-slate-600 py-2">
        <button className="min-w-0 flex-1 truncate text-left text-sky-200" onClick={() => {
          reset(chat); setChats(undefined);
        }}>{chat.messages[0]?.content}</button>
        <button onClick={() => void load(chat.id)}>Delete</button>
      </div>)}
    </div>}
  </div>;
}
