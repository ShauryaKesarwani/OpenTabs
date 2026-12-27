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
