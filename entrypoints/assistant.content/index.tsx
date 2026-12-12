import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { openAssistantMessage } from '../../src/protocol/assistant';
import { getAssistantVisibility } from '../../src/settings/assistant-visibility';
import { FloatingAssistant } from '../../src/ui/FloatingAssistant';
import styles from './style.css?inline';

export default defineContentScript({
  matches: ['http://127.0.0.1/opentabs-fixture.html', 'http://localhost/opentabs-fixture.html'],
  includeGlobs: ['http://127.0.0.1:4173/opentabs-fixture.html*', 'http://localhost:4173/opentabs-fixture.html*'],
  main(ctx) {
    let mounting: Promise<void> | undefined;
    let root: ReturnType<typeof createRoot> | undefined;
    let openVersion = 0;

    function render() {
      root?.render(<FloatingAssistant openVersion={openVersion} />);
    }

    function mount() {
      if (!mounting) {
        mounting = createShadowRootUi(ctx, {
          name: 'opentabs-assistant',
          position: 'inline',
          anchor: 'body',
          mode: 'closed',
          isolateEvents: true,
          css: styles.replaceAll(':root', ':host'),
          onMount(container) {
            root = createRoot(container);
            render();
            return root;
          },
          onRemove(mountedRoot) {
            mountedRoot?.unmount();
            root = undefined;
          },
        }).then((ui) => ui.mount()).catch((error: unknown) => {
          mounting = undefined;
          throw error;
        });
      }
      return mounting;
    }

    const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
      if (sender.id !== browser.runtime.id || message?.type !== openAssistantMessage.type) return;
      openVersion += 1;
      void mount().then(() => {
        render();
        respond(true);
      }, () => respond(false));
      return true;
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));

    const fixtureOrigins = ['http://127.0.0.1:4173', 'http://localhost:4173'];
    if (fixtureOrigins.includes(location.origin) && location.pathname === '/opentabs-fixture.html') {
      void getAssistantVisibility().then((visible) => visible ? mount() : undefined).catch(() => {});
    }
  },
});
