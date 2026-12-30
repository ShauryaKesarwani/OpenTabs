import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { watchShortcut } from '../src/settings/watch-shortcut';
import { installShortcut } from '../src/ui/shortcut';

export default defineContentScript({
  registration: 'runtime',
  main(ctx) {
    if (globalThis.openTabsRemoveShortcut) return;
    const shortcut = watchShortcut();
    ctx.onInvalidated(shortcut.stop);
    ctx.onInvalidated(installShortcut(() => {
      void browser.runtime.sendMessage({ type: 'shortcut-open' }).catch(() => {});
    }, shortcut.current));
  },
});
