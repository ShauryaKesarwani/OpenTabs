import { browser } from 'wxt/browser';
import type { Continuation } from './continuation';
import { sameSearch, sameLanding } from './routine';
import { trace } from './diagnostics';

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
  browser.tabs.onUpdated.addListener((id, change, tab) => {
    if (!change.url && !change.status) return;
    void ordered(async () => {
      const item = peek(id);
      if (!item) return;
      if (tab.url === 'about:blank' || change.url === 'about:blank') return;
      if (change.url && change.url !== item.url && /^https?:\/\//.test(change.url) &&
          (item.arriving || sameLanding(item.url, change.url))) {
        const url = new URL(change.url);
        if (url.username || url.password) return replace(id);
        const automatic = !!item.auto && (sameLanding(item.url, url.href) ||
          (item.action.tool === 'search' && sameSearch(item.url, url.href)));
        trace('handoff.redirect', { tab: id, automatic });
        await replace(id, { ...item, url: url.href, auto: automatic, redirected: true, arriving: change.status !== 'complete' });
      } else if (change.url && change.url !== item.url) {
        trace('handoff.drop', { tab: id, reason: 'unplanned-navigation' });
        await replace(id);
      } else if (change.status === 'complete' && item.arriving) {
        await replace(id, { ...item, arriving: false });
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
