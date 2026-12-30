import { browser } from 'wxt/browser';
import { defaultShortcut, readShortcut } from './shortcut';

// Follow changes from settings without reloading open pages.
export function watchShortcut() {
  let current = defaultShortcut;
  void browser.storage.local.get('shortcut').then(({ shortcut }) => { current = readShortcut(shortcut); }).catch(() => {});
  const update = (changes: Record<string, { newValue?: unknown }>) => { if (changes.shortcut) current = readShortcut(changes.shortcut.newValue); };
  browser.storage.local.onChanged.addListener(update);
  return { current: () => current, stop: () => browser.storage.local.onChanged.removeListener(update) };
}
