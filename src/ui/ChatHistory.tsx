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

export function ChatHistory({ provider, choose }: { provider: PublicProvider; choose: (chat: Chat) => void }) {
  const [chats, setChats] = useState<Chat[]>();
  const [error, setError] = useState('');
  useEffect(() => { void load(); }, []);
  async function load(id?: string) {
    setError('');
    try {
      const reply = await historyRequest(provider, id ?? 'list');
      if (reply?.error) return setError(reply.error);
      if (id) setChats(items => items?.filter(item => item.id !== id));
      else setChats(reply.chats);
    } catch { setError('Could not connect to OpenTabs. Refresh this tab and try History again.'); }
  }
  return <div className="history">
    {error && <p role="alert">{error}</p>}
    {chats && !chats.length && <p className="quiet">No chats yet. They stay until you close the browser.</p>}
    {chats?.map(chat => <div key={chat.id} className="history-row">
      <button type="button" title={chat.messages[0]?.content} onClick={() => choose(chat)}>{chat.title}</button>
      <button type="button" className="link" aria-label={`Delete ${chat.title}`} onClick={() => void load(chat.id)}>Delete</button>
    </div>)}
  </div>;
}
