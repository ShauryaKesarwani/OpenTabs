import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { openAssistantMessage } from '../../src/protocol/assistant';
import { createDemoFormHandler } from '../../src/browser/demo-form';
import { isDemoFixture, isDemoMessage } from '../../src/protocol/demo-form';
import { getAssistantVisibility } from '../../src/settings/assistant-visibility';
import { FloatingAssistant } from '../../src/ui/FloatingAssistant';
import { createDemoFeedback } from '../../src/ui/demo-feedback';
import { createActionFeedback } from '../../src/ui/action-feedback';
import { watchShortcut } from '../../src/settings/watch-shortcut';
import { defaultTheme, watchTheme } from '../../src/settings/theme';
import { installShortcut } from '../../src/ui/shortcut';
import { createPageTools } from '../../src/browser/page-tools';
import { handleAttachment, prepareAttachment } from '../../src/browser/attachment';
import { documentKey } from '../../src/ui/agent-client';
import { sensitiveAreas } from '../../src/browser/point';
import styles from './style.css?inline';

export default defineContentScript({
  matches: ['http://127.0.0.1/opentabs-fixture.html', 'http://localhost/opentabs-fixture.html'],
  includeGlobs: ['http://127.0.0.1:4173/opentabs-fixture.html*', 'http://localhost:4173/opentabs-fixture.html*'],
  main(ctx) {
    let ui: { mount: () => void; remove: () => void } | undefined;
    let mounting: Promise<void> | undefined;
    let root: ReturnType<typeof createRoot> | undefined;
    let feedbackLayer: HTMLElement | undefined;
    let assistantContainer: HTMLElement | undefined;
    let openVersion = 0;
    let theme = defaultTheme;
    let themed: HTMLElement | undefined;
    let restored = false;
    let view: 'new' | 'history' | undefined;
    const demo = isDemoFixture(location.href);
    const pageTools = createPageTools(createActionFeedback(() => feedbackLayer));
    const feedback = createDemoFeedback();
    const handleDemoForm = createDemoFormHandler(async (input) => {
      if (!feedbackLayer) throw new Error('Demo closed');
      const button = assistantContainer?.querySelector('.character')?.getBoundingClientRect();
      return feedback.move(feedbackLayer, input, {
        x: button?.left ?? window.innerWidth - 24,
        y: button?.top ?? window.innerHeight - 24,
      });
    }, feedback.clear);

    function render() {
      root?.render(<FloatingAssistant hide={hide} openVersion={openVersion} view={view} demo={demo} restored={restored} />);
    }

    // Gone from this page until the shortcut or the toolbar button brings it back.
    function hide() {
      ui?.remove();
      ui = undefined;
      mounting = undefined;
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
            themed = container;
            container.dataset.theme = theme;
            assistantContainer = document.createElement('div');
            feedbackLayer = document.createElement('div');
            feedbackLayer.className = 'demo-feedback';
            feedbackLayer.setAttribute('aria-hidden', 'true');
            container.append(assistantContainer, feedbackLayer);
            root = createRoot(assistantContainer);
            render();
            return root;
          },
          onRemove(mountedRoot) {
            feedback.clear();
            mountedRoot?.unmount();
            root = undefined;
            assistantContainer = undefined;
            themed = undefined;
            feedbackLayer = undefined;
          },
        }).then(created => { ui = created; ui.mount(); }).catch((error: unknown) => {
          mounting = undefined;
          throw error;
        });
      }
      return mounting;
    }

    function open(next?: 'new' | 'history', restore = false) {
      view = next;
      restored = restore;
      openVersion += 1;
      return mount().then(render);
    }
    ctx.onInvalidated(watchTheme(next => {
      theme = next;
      if (themed) themed.dataset.theme = next;
    }));
    const shortcut = watchShortcut();
    ctx.onInvalidated(shortcut.stop);
    ctx.onInvalidated(installShortcut(() => void open().catch(() => {}), shortcut.current));
    const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
      if (sender.id !== browser.runtime.id) return;
      if (sender.url?.split('#')[0] === browser.runtime.getURL('/options.html')) {
        respond(handleAttachment(message));
        return;
      }
      if (sender.tab) return;
      if (message?.type === 'agent-ping') {
        respond({ documentKey, url: location.href });
        return;
      }
      if (message?.type === 'agent-page' && message.documentKey === documentKey) {
        if (message.url && message.url !== location.href) {
          respond({ stale: true });
          return;
        }
        if (message.action?.tool === 'screen-masks') {
          const masks = [...sensitiveAreas(), ...[...assistantContainer?.querySelectorAll('.chat-panel,.voice-card,.menu,.character') ?? []].map(node => node.getBoundingClientRect())].filter(r =>
            r.width && r.height && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight)
            .map(r => [r.left, r.top, r.width, r.height]);
          respond({ width: innerWidth, height: innerHeight, masks });
          return;
        }
        if (message.action?.tool === 'prepare-file' && typeof message.action.label === 'string') {
          respond(prepareAttachment(message.action.label));
          return;
        }
        if (message.action?.type === 'attach-once') {
          respond(handleAttachment(message.action));
          return;
        }
        void pageTools(message.action, message.taskId, message.resumeField === true).then(respond, () => respond({ error: 'Page tool failed.' }));
        return true;
      }
      if (!isDemoMessage(message, openAssistantMessage.type)) {
        const result = handleDemoForm(message);
        if (result instanceof Promise) {
          void result.then(respond, () => respond({ error: 'Demo interrupted.' }));
          return true;
        }
        if (result) respond(result);
        return;
      }
      if ('destination' in message && message.destination && message.destination !== location.href) return;
      if ('restore' in message && message.restore && assistantContainer?.querySelector('section:not([hidden])')) {
        respond(true);
        return;
      }
      const next = 'view' in message && (message.view === 'new' || message.view === 'history') ? message.view : undefined;
      void open(next, 'restore' in message && message.restore === true).then(() => respond(true), () => respond(false));
      return true;
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));

    if (demo) {
      void getAssistantVisibility().then((visible) => visible ? mount() : undefined).catch(() => {});
    }
  },
});
