import type { browser, Browser } from 'wxt/browser';
import type { Progress } from '../protocol/agent';
import { matchesTab } from './tab-list.ts';

type API = typeof browser;
type Scope = { tabId: number; windowId: number; documentKey: string };
type Prompt = NonNullable<Progress['prompt']>;
type Target = { id: number; url: string; title: string; documentId: string };

// Keep the full URL and document identity in the worker, out of the panel and model.
// A new executor is created after the reply. Only the original pending prompt can authorize it.
const approvals = new WeakMap<Prompt, { scope: Scope; query: string; target: Target }>();
export class DiscardError extends Error {}
export class UnclearTab extends DiscardError {}

// Runs in the isolated world. No text, control values or media details leave the tab.
// Only accept simple, static documents. There is no universal unsaved-changes API.
export function discardCheck(url: string) {
  if (location.href !== url || document.readyState !== 'complete') return 'changed';
  if (document.querySelector('audio, video') || document.pictureInPictureElement) return 'media';
  if (document.designMode !== 'off' || document.querySelector(
    'input, textarea, select, form, [contenteditable], [role="textbox"], [role="combobox"], canvas')) return 'work';
  if (document.querySelector('iframe, frame, object, embed, script, [is], [onbeforeunload]')) return 'unknown';
  for (const node of document.querySelectorAll('*')) {
    if (node.shadowRoot || node.localName.includes('-') || node.getAttributeNames().some(name => name.startsWith('on'))) return 'unknown';
  }
  // Firefox 148 omits InjectionResult.documentId. This marker lives only in our
  // isolated per-frame global and disappears on a same-URL reload.
  const world = globalThis as typeof globalThis & { openTabsDiscardKey?: string };
  world.openTabsDiscardKey ??= crypto.getRandomValues(new Uint32Array(4)).join('-');
  return { key: world.openTabsDiscardKey };
}

async function inspect(api: API, scope: Scope, query: string, signal: AbortSignal): Promise<Target> {
  signal.throwIfAborted();
  if (typeof api.tabs.discard !== 'function') throw new DiscardError('This browser does not support unloading tabs.');
  if (!await api.permissions.contains({ permissions: ['tabs'] })) throw new DiscardError('Tab access required.');
  const open = await api.tabs.query({ windowId: scope.windowId });
  // Count protected matches too. Silently choosing the only discardable match could unload the wrong tab.
  const matches = open.filter(tab => tab.windowId === scope.windowId && matchesTab(tab, query.toLowerCase()));
  if (matches.length > 1) throw new UnclearTab('Several tabs match. Which unique title or site should I unload?');
  const tab = matches[0];
  if (!tab?.id || !tab.url) throw new UnclearTab('No matching tab in this window. Which title or site should I unload?');
  const { id, url, title = '' } = tab;
  const site = new URL(url);
  const grant = { permissions: ['tabs' as const], origins: [`${site.protocol}//${site.hostname}/*`] };
  checkProtected(tab, scope);
  if (!await api.permissions.contains(grant)) throw new DiscardError('Site access is needed to check for media and unsaved work.');
  signal.throwIfAborted();
  const [check] = await api.scripting.executeScript({ target: { tabId: id }, func: discardCheck, args: [url] });
  if (check?.result === 'media') throw new DiscardError('That tab contains media. Left it loaded.');
  if (check?.result === 'work') throw new DiscardError('That tab may contain unsaved work. Left it loaded.');
  if (check?.frameId !== 0 || !check.result || typeof check.result !== 'object' || typeof check.result.key !== 'string' || !check.result.key) {
    throw new DiscardError('Cannot verify that document is free of media and unsaved work. Left it loaded.');
  }
  if (!await api.permissions.contains(grant)) throw new DiscardError('Tab or site access was revoked.');
  const latest = await api.tabs.get(id);
  if (latest.id !== id || latest.windowId !== scope.windowId || latest.incognito || latest.url !== url || (latest.title ?? '') !== title) {
    throw new DiscardError('That tab changed while checking it. Left it loaded.');
  }
  checkProtected(latest, scope);
  signal.throwIfAborted();
  return { id, url, title, documentId: check.documentId ?? check.result.key };
}

function checkProtected(tab: Browser.tabs.Tab, scope: Scope) {
  // Use native active/selected flags. Test browsers can report visible, focused background documents.
  if (tab.id === scope.tabId || tab.active !== false || tab.highlighted || tab.pinned ||
      (tab.splitViewId !== undefined && tab.splitViewId !== -1)) throw new DiscardError('Current, selected, pinned and split tabs are protected.');
  if (tab.discarded !== false || tab.frozen || tab.status !== 'complete' || tab.pendingUrl || tab.autoDiscardable === false) {
    throw new DiscardError('That tab is unloaded, loading or protected by the browser.');
  }
  if (tab.audible !== false) throw new DiscardError('Cannot rule out playing audio in that tab.');
  // Firefox additionally exposes capture state outside the shared WXT types.
  if ('sharingState' in tab && tab.sharingState && Object.values(tab.sharingState).some(Boolean)) {
    throw new DiscardError('That tab may be sharing media. Left it loaded.');
  }
}

export async function reviewDiscard(api: API, scope: Scope, query: string, signal: AbortSignal) {
  const target = await inspect(api, scope, query, signal);
  const destination = new URL(target.url).origin;
  const title = target.title.replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 100);
  const prompt: Prompt = { kind: 'approval', automatic: false, destination, choices: ['Unload once', 'Decline'],
    text: `Unload tab ${target.id} at ${destination}?\nTitle: ${JSON.stringify(title)}\nIt will reload when selected. Any unsaved state could be lost.` };
  approvals.set(prompt, { scope: { ...scope }, query, target });
  return prompt;
}

export async function discardApproved(api: API, scope: Scope, query: string, signal: AbortSignal, prompt?: Prompt, answer?: string) {
  const approved = prompt && approvals.get(prompt);
  if (prompt) approvals.delete(prompt);
  if (!approved || answer !== 'Unload once' || approved.query !== query || approved.scope.tabId !== scope.tabId ||
      approved.scope.documentKey !== scope.documentKey || approved.scope.windowId !== scope.windowId) {
    throw new DiscardError('One-time approval is required to unload that tab.');
  }
  const current = await inspect(api, scope, query, signal);
  const target = approved.target;
  if (current.id !== target.id || current.documentId !== target.documentId || current.url !== target.url || current.title !== target.title) {
    throw new DiscardError('The tab changed after approval. Left it loaded.');
  }
  signal.throwIfAborted();
  // Firefox resolves with no tab, even for some no-ops. Chromium can return a Tab or undefined.
  // Never omit the ID (Chromium could choose another tab), and never retry an uncertain write.
  try {
    await api.tabs.discard(target.id);
    const after = await api.tabs.get(target.id);
    if (after.id === target.id && after.windowId === scope.windowId && after.discarded === true) return { discarded: true };
  } catch { /* The browser may have acted despite the missing response. */ }
  throw new DiscardError('Could not confirm unloading. Check the tab before trying again.');
}
