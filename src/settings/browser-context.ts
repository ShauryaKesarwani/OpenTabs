import { browser } from 'wxt/browser';

// WXT's cross-browser types do not yet include Firefox's data_collection key.
const categories = ['websiteContent', 'browsingActivity'];
export async function canShareContext() {
  if (!import.meta.env.FIREFOX) return true;
  const grants = await browser.permissions.getAll();
  if (!('data_collection' in grants)) return true; // Older browsers use the in-panel opt-in.
  const allowed = grants.data_collection;
  return Array.isArray(allowed) && categories.every((category) => allowed.includes(category));
}

export function requestContextPermission() {
  const permission = { data_collection: categories };
  return browser.permissions.request(permission as Parameters<typeof browser.permissions.request>[0]);
}

// 'sites' opens other websites, 'screen' also allows a picture of the visible tab.
export const accessKinds = ['page', 'tabs', 'sites', 'screen'] as const;
export type Access = typeof accessKinds[number];
export const everywhere = { origins: ['<all_urls>'] };

export function hasAccess(kind: Access, url?: string) {
  if (kind === 'page') return canShareContext();
  if (kind === 'tabs') return browser.permissions.contains({ permissions: ['tabs'] });
  if (kind === 'screen') return browser.permissions.contains(everywhere);
  return browser.permissions.contains({ origins: url ? [sitePattern(url)] : ['https://*/*', 'http://*/*'] });
}
export function sitePattern(url: string) {
  const { protocol, hostname } = new URL(url);
  return `${protocol}//${hostname}/*`;
}

// Ask at the moment a task needs something, then carry on.
export async function ensureAccess(kind: Access, signal: AbortSignal, target?: string) {
  if (await hasAccess(kind, target)) return true;
  signal.throwIfAborted();
  // Native prompts require a user gesture in an extension page, not an async worker.
  const url = `${browser.runtime.getURL('/options.html')}#grant-${kind}${target ? `/${encodeURIComponent(new URL(target).origin)}` : ''}`;
  // A small window keeps the page in view. Firefox anchors its prompt to a normal tab.
  const small = import.meta.env.FIREFOX ? undefined
    : await browser.windows.create({ url, type: 'popup', width: 440, height: 400, focused: true }).catch(() => undefined);
  const tabId = small?.tabs?.[0]?.id ?? (await browser.tabs.create({ url })).id;
  await new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      browser.tabs.onRemoved.removeListener(removed);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const removed = (id: number) => { if (id === tabId) finish(); };
    const timer = setTimeout(finish, 60000);
    browser.tabs.onRemoved.addListener(removed);
    signal.addEventListener('abort', finish);
  });
  signal.throwIfAborted();
  return hasAccess(kind, target);
}
