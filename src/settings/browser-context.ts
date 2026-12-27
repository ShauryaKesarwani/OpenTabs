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

export async function ensureAccess(kind: 'page' | 'tabs', signal: AbortSignal) {
  const allowed = () => kind === 'page' ? canShareContext() : browser.permissions.contains({ permissions: ['tabs'] });
  if (await allowed()) return true;
  signal.throwIfAborted();
  // Native prompts require a user gesture in an extension page, not an async worker.
  const url = `${browser.runtime.getURL('/options.html')}#grant-${kind}`;
  const tab = await browser.tabs.create({ url });
  await new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      browser.tabs.onRemoved.removeListener(removed);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const removed = (id: number) => { if (id === tab.id) finish(); };
    const timer = setTimeout(finish, 60000);
    browser.tabs.onRemoved.addListener(removed);
    signal.addEventListener('abort', finish);
  });
  signal.throwIfAborted();
  return allowed();
}
