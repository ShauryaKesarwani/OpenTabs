import { defaultShortcut, matchesShortcut, type Shortcut } from '../settings/shortcut.ts';

// Shared by repeated injections into the extension's isolated world.
declare global {
  var openTabsRemoveShortcut: (() => void) | undefined;
}

export function installShortcut(open: () => void, shortcut: () => Shortcut = () => defaultShortcut): () => void {
  globalThis.openTabsRemoveShortcut?.();
  let timer: number | undefined;

  function cancel() {
    window.clearTimeout(timer);
    timer = undefined;
  }

  function keydown(event: KeyboardEvent) {
    if (!event.isTrusted) return;
    if (!matchesShortcut(shortcut(), event)) {
      cancel();
      return;
    }
    if (!shortcut().hold) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) open();
      return;
    }
    if (event.repeat || timer !== undefined) return;
    timer = window.setTimeout(open, 500);
  }

  function keyup(event: KeyboardEvent) {
    if (event.isTrusted && event.code === shortcut().code) cancel();
  }

  function remove() {
    cancel();
    window.removeEventListener('keydown', keydown, true);
    window.removeEventListener('keyup', keyup, true);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('pagehide', cancel);
    document.removeEventListener('visibilitychange', cancel);
    if (globalThis.openTabsRemoveShortcut === remove) globalThis.openTabsRemoveShortcut = undefined;
  }

  window.addEventListener('keydown', keydown, true);
  window.addEventListener('keyup', keyup, true);
  window.addEventListener('blur', cancel);
  window.addEventListener('pagehide', cancel);
  document.addEventListener('visibilitychange', cancel);
  globalThis.openTabsRemoveShortcut = remove;
  return remove;
}
