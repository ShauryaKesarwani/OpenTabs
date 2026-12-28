import { browser } from 'wxt/browser';
import { z } from '../protocol/schema';
import { openPanel } from './open-panel';

const panel = z.strictObject({ type: z.literal('panel-state'), open: z.boolean(), chatId: z.uuid().nullable() });
const key = (id: number) => `panel:${id}`;
const chat = (id: number) => `conversation:${id}`;
const owner = (windowId: number) => `panelOwner:${windowId}`;

export async function follow(tabId: number, chatId: string | null) {
  await browser.storage.session.set({ [key(tabId)]: true, [chat(tabId)]: chatId });
}

// The panel belongs to the tab, not to the document. Restoring it never starts a model call.
export function installPanelSession() {
  browser.runtime.onMessage.addListener((message, sender, respond) => {
    const tab = sender.tab;
    if (sender.id !== browser.runtime.id || sender.frameId !== 0 || !tab?.id || tab.incognito ||
        !sender.url || !/^https?:\/\//.test(sender.url) || message?.type !== 'panel-state') return;
    const state = panel.safeParse(message).data;
    if (!state) return;
    const work = state.open
      ? browser.storage.session.set({ [key(tab.id)]: true, [chat(tab.id)]: state.chatId,
        ...(tab.active && { [owner(tab.windowId)]: tab.id }) })
      : browser.storage.session.remove(key(tab.id));
    void work.then(() => respond(true), () => respond(false));
    return true;
  });
  browser.tabs.onRemoved.addListener(id => void browser.storage.session.remove([key(id), chat(id)]));
  browser.tabs.onUpdated.addListener((id, change, tab) => {
    if (change.status === 'complete' && tab.active && !tab.incognito) void restorePanel(id);
  });
  browser.tabs.onCreated.addListener(tab => {
    if (tab.id && tab.active && !tab.incognito) void inherit(tab.id, tab.windowId, tab.openerTabId);
  });
  browser.tabs.onActivated.addListener(({ tabId, windowId }) => {
    void browser.storage.session.set({ [owner(windowId)]: tabId });
    void restorePanel(tabId);
  });
  browser.windows.onRemoved.addListener(id => void browser.storage.session.remove(owner(id)));
}

async function inherit(tabId: number, windowId: number, opener?: number) {
  const source = opener ?? (await browser.storage.session.get(owner(windowId)))[owner(windowId)];
  if (typeof source !== 'number' || source === tabId) return;
  const state = await browser.storage.session.get([key(source), chat(source), key(tabId)]);
  if (!state[key(source)] || state[key(tabId)]) return;
  const tab = await browser.tabs.get(source).catch(() => undefined);
  if (!tab || tab.windowId !== windowId || tab.incognito) return;
  const conversation = state[chat(source)];
  await follow(tabId, typeof conversation === 'string' ? conversation : null);
  void restorePanel(tabId);
}

const restoring = new Set<number>();
export async function restorePanel(id: number) {
  const state = await browser.storage.session.get(key(id));
  if (!state[key(id)]) return;
  const tab = await browser.tabs.get(id).catch(() => undefined);
  if (!tab?.active || tab.incognito || tab.status !== 'complete' || (tab.url && !/^https?:\/\//.test(tab.url))) return;
  if (restoring.has(id)) return;
  restoring.add(id);
  try {
    await openPanel(id, undefined, tab.url, true);
  } finally {
    restoring.delete(id);
  }
}
