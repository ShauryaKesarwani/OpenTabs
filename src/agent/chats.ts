import type { AgentStart } from '../protocol/agent';
import { browser } from 'wxt/browser';
import { z } from '../protocol/schema';
import { maxMessageLength, maxMessages } from '../protocol/assistant';
import { getProviderSettings } from '../settings/provider';
import { candidates, signals } from '../memory/preferences';
import { statedFact } from '../memory/records';
import { learnNote } from '../memory';
import { localTitle, modelTitle } from './titles';

const chat = z.strictObject({
  id: z.uuid(), updated: z.number(), title: z.string().max(80),
  messages: z.array(z.strictObject({
    role: z.enum(['user', 'assistant']), content: z.string().max(maxMessageLength),
  })).min(1).max(maxMessages),
});
export type Chat = z.infer<typeof chat>;
type Saved = Omit<Chat, 'title'>;
const request = z.strictObject({
  type: z.literal('chat-history'), baseUrl: z.string().max(2048), model: z.string().max(200),
  change: z.union([z.literal('list'), z.literal('current'), z.uuid()]),
});
const key = 'recentChats';
const storedChat = chat.extend({
  scope: z.string(), named: z.boolean().optional(), epoch: z.string().optional(),
  cues: z.array(z.array(z.object({ note: z.string(), explicit: z.boolean() }))).optional(),
});
let queue = Promise.resolve();
export function installChats() {
  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id || !sender.tab?.id || sender.frameId !== 0 ||
        !sender.url || !/^https?:\/\//.test(sender.url) || message?.type !== 'chat-history') return;
    const data = request.safeParse(message).data;
    if (!data || sender.tab.incognito) {
      respond({ error: data?.change === 'list' ? 'History unavailable in this tab.' : undefined });
      return;
    }
    enqueue(data, sender.tab.id).then(respond, () => respond({ error: 'Could not access recent chats.' }));
    return true;
  });
}

type Change = { baseUrl: string; model: string; change: Saved | { id: string; title: string } | string };
function enqueue(data: Change, tabId: number) {
  const result = queue.then(() => update(data, tabId));
  queue = result.then(() => {}, () => {});
  return result;
}

export function recordChat(start: AgentStart, tabId: number, reply?: string) {
  const { baseUrl, model, chatId: id } = start;
  const messages = reply ? [...start.messages, { role: 'assistant' as const, content: reply }] : start.messages;
  return enqueue({ baseUrl, model, change: { id, messages, updated: Date.now() } }, tabId);
}

// One short extra request per conversation, after its first reply. Failure keeps the local title.
export async function nameChat({ baseUrl, model, chatId: id, messages }: AgentStart, reply: string, tabId: number) {
  if (messages.length > 2) return;
  const settings = await getProviderSettings();
  if (settings?.baseUrl !== baseUrl || settings.model !== model) return;
  const title = await modelTitle(settings, [...messages.slice(-1), { role: 'assistant', content: reply }]);
  if (title) await enqueue({ baseUrl, model, change: { id, title } }, tabId);
}

async function update(data: Change, tabId: number) {
  const pointer = `conversation:${tabId}`;
  const settings = await getProviderSettings();
  if (settings?.baseUrl !== data.baseUrl) {
    throw Error('Provider changed');
  }
  // Changing the model keeps the conversation. Another provider never sees it.
  const scope = data.baseUrl;
  const records = (await browser.storage.session.get(key))[key];
  const stored = (Array.isArray(records) ? records : []).flatMap(record => {
    const parsed = storedChat.safeParse(record);
    return parsed.success ? [parsed.data] : [];
  });
  const { change } = data;
  if (change === 'list' || change === 'current') {
    const current = change === 'current' ? (await browser.storage.session.get(pointer))[pointer] : undefined;
    return { chats: stored.filter(item => item.scope === scope && (change === 'list' || item.id === current))
      .map(({ id, updated, title, messages }) => ({ id, updated, title, messages })) };
  }
  if (typeof change !== 'string' && 'title' in change) {
    await browser.storage.session.set({ [key]: stored.map(item => item.scope === scope && item.id === change.id ? { ...item, title: change.title, named: true } : item) });
    return { saved: true };
  }
  const id = typeof change === 'string' ? change : change.id;
  const kept = stored.filter(item => item.scope !== scope || item.id !== id);
  let learned = 0;
  if (typeof change !== 'string') {
    const previous = stored.find(item => item.scope === scope && item.id === id);
    const { learningEpoch, learnFacts } = await browser.storage.local.get(['learningEpoch', 'learnFacts']);
    const epoch = typeof learningEpoch === 'string' ? learningEpoch : undefined;
    const cues = epoch && previous?.epoch === epoch ? previous?.cues ?? [] : [];
    const input = change.messages.at(-2);
    const completed = change.messages.at(-1)?.role === 'assistant' && input?.role === 'user';
    if (completed && learnFacts === true) {
      const fact = statedFact(input.content);
      if (fact && await learnNote(fact, 'chat-fact')) learned++;
    }
    if (completed && epoch) {
      cues.push(signals(input.content));
      if (cues.length === 4) {
        for (const { note, count } of candidates(cues)) {
          if (await learnNote(note, 'learned', count)) learned++;
        }
        cues.length = 0;
      }
    }
    kept.unshift({ ...change, title: previous?.title ?? localTitle(change.messages[0]!.content), ...(previous?.named && { named: true }), updated: Date.now(), scope, ...(epoch && { epoch }), cues });
  }
  await browser.storage.session.set({ [key]: kept.slice(0,12), ...(typeof change !== 'string' && { [pointer]: id }) });
  return { saved: true, learned };
}
