import type { AgentStart } from '../protocol/agent';
import { browser } from 'wxt/browser';
import { z } from '../protocol/schema';
import { maxMessageLength, maxMessages } from '../protocol/assistant';
import { getProviderSettings } from '../settings/provider';
import { candidates, signals } from '../memory/preferences';
import { learnPreference } from '../memory';

const chat = z.strictObject({
  id: z.uuid(), updated: z.number(),
  messages: z.array(z.strictObject({
    role: z.enum(['user', 'assistant']), content: z.string().max(maxMessageLength),
  })).min(1).max(maxMessages),
});
export type Chat = z.infer<typeof chat>;
const request = z.strictObject({
  type: z.literal('chat-history'), baseUrl: z.string().max(2048), model: z.string().max(200),
  change: z.union([z.literal('list'), z.literal('current'), z.uuid()]),
});
const key = 'recentChats';
const storedChat = chat.extend({
  scope: z.string(), epoch: z.string().optional(),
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

type Change = { baseUrl: string; model: string; change: Chat | string };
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

async function update(data: Change, tabId: number) {
  const pointer = `conversation:${tabId}`;
  const settings = await getProviderSettings();
  if (settings?.baseUrl !== data.baseUrl || settings.model !== data.model) {
    throw Error('Provider changed');
  }
  const scope = JSON.stringify([data.baseUrl, data.model]);
  const records = (await browser.storage.session.get(key))[key];
  const stored = (Array.isArray(records) ? records : []).flatMap(record => {
    const parsed = storedChat.safeParse(record);
    return parsed.success ? [parsed.data] : [];
  });
  const { change } = data;
  if (change === 'list' || change === 'current') {
    const current = change === 'current' ? (await browser.storage.session.get(pointer))[pointer] : undefined;
    return { chats: stored.filter(item => item.scope === scope && (change === 'list' || item.id === current))
      .map(({ id, updated, messages }) => ({ id, updated, messages })) };
  }
  const id = typeof change === 'string' ? change : change.id;
  const kept = stored.filter(item => item.scope !== scope || item.id !== id);
  let learned = 0;
  if (typeof change !== 'string') {
    const previous = stored.find(item => item.scope === scope && item.id === id);
    const { learningEpoch } = await browser.storage.local.get('learningEpoch');
    const epoch = typeof learningEpoch === 'string' ? learningEpoch : undefined;
    const cues = epoch && previous?.epoch === epoch ? previous?.cues ?? [] : [];
    const input = change.messages.at(-2);
    if (change.messages.at(-1)?.role === 'assistant' && epoch && input?.role === 'user') {
      cues.push(signals(input.content));
      if (cues.length === 4) {
        for (const { note, count } of candidates(cues)) {
          if (await learnPreference(note, count)) learned++;
        }
        cues.length = 0;
      }
    }
    kept.unshift({ ...change, updated: Date.now(), scope, ...(epoch && { epoch }), cues });
  }
  await browser.storage.session.set({ [key]: kept.slice(0,12), ...(typeof change !== 'string' && { [pointer]: id }) });
  return { saved: true, learned };
}
