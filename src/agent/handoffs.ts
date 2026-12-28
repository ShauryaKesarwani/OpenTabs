import { browser } from 'wxt/browser';
import type { Continuation } from './continuation';
import { openPanel } from '../browser/open-panel';

// Serialize browser dispatch with destination events and one-shot claims. In particular,
// onUpdated can fire before tabs.update resolves, and a new tab's ID is only known afterwards.
let tail = Promise.resolve();
export function ordered<T>(work: () => Promise<T>) {
  const result = tail.then(work);
  tail = result.then(() => {}, () => {});
  return result;
}

const key = 'agentHandoffs';
const items = new Map<number, Continuation>();
let timer: ReturnType<typeof setTimeout> | undefined;

async function persist() {
  clearTimeout(timer);
  const now = Date.now();
  for (const item of items.values()) if (item.expires <= now) items.delete(item.tabId);
  await browser.storage.session.set({ [key]: [...items.values()] });
  if (items.size) {
    const expires = Math.min(...[...items.values()].map(item => item.expires));
    timer = setTimeout(() => void ordered(persist), expires - Date.now());
  }
}

export function peek(tabId: number) {
  return items.get(tabId);
}

export async function reveal(tabId: number) {
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  const item = peek(tabId);
  if (!item || item.expires <= Date.now() || !tab?.active || tab.incognito ||
      tab.windowId !== item.windowId || tab.status !== 'complete' || (tab.url && tab.url !== item.url)) return;
  await openPanel(tabId, undefined, item.url);
}

export async function replace(tabId: number, item?: Continuation) {
  if (item) items.set(tabId, item);
  else if (!items.delete(tabId)) return;
  await persist();
}

export function installHandoffs() {
  void ordered(async () => {
    const stored = (await browser.storage.session.get(key))[key] as Continuation[] | undefined;
    if (!stored) return;
    for (const item of stored) if (item.chatId && item.messages) items.set(item.tabId, item);
    await persist();
  });
  browser.tabs.onRemoved.addListener(id => void ordered(() => replace(id)));
  browser.tabs.onUpdated.addListener((id, change) => {
    if (!change.url && !change.status) return;
    void ordered(async () => {
      const item = peek(id);
      if (!item) return;
      if ((change.url && change.url !== item.url) || (change.status === 'loading' && !item.arriving)) {
        await replace(id);
      } else if (change.status === 'complete' && item.arriving) {
        await replace(id, { ...item, arriving: false });
        void reveal(id);
      }
    });
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.openAiCompatibleProvider) return;
    void ordered(async () => {
      items.clear();
      await persist();
    });
  });
}
