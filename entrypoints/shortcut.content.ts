import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { installShortcut } from '../src/ui/shortcut';

export default defineContentScript({
  registration: 'runtime',
  main(ctx) {
    if (globalThis.openTabsRemoveShortcut) return;
    ctx.onInvalidated(installShortcut(() => {
      void browser.runtime.sendMessage({ type: 'shortcut-open' }).catch(() => {});
    }));
  },
});
