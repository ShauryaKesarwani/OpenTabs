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
import styles from './style.css?inline';

export default defineContentScript({
  matches: ['http://127.0.0.1/opentabs-fixture.html', 'http://localhost/opentabs-fixture.html'],
  includeGlobs: ['http://127.0.0.1:4173/opentabs-fixture.html*', 'http://localhost:4173/opentabs-fixture.html*'],
  main(ctx) {
    let mounting: Promise<void> | undefined;
    let root: ReturnType<typeof createRoot> | undefined;
    let feedbackLayer: HTMLElement | undefined;
    let assistantContainer: HTMLElement | undefined;
    let openVersion = 0;
    const demo = isDemoFixture(location.href);
    const feedback = createDemoFeedback();
    const handleDemoForm = createDemoFormHandler((inputs) => {
      if (!feedbackLayer) return;
      const button = assistantContainer?.querySelector('.character')?.getBoundingClientRect();
      feedback.show(feedbackLayer, inputs, {
        x: button?.left ?? window.innerWidth - 24,
        y: button?.top ?? window.innerHeight - 24,
      });
    }, feedback.clear);

    function render() {
      root?.render(<FloatingAssistant openVersion={openVersion} demo={demo} />);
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
            feedbackLayer = undefined;
          },
        }).then((ui) => ui.mount()).catch((error: unknown) => {
          mounting = undefined;
          throw error;
        });
      }
      return mounting;
    }

    const onMessage: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender, respond) => {
      if (sender.id !== browser.runtime.id || sender.tab) return;
      if (!isDemoMessage(message, openAssistantMessage.type)) {
        const result = handleDemoForm(message);
        if (result) respond(result);
        return;
      }
      openVersion += 1;
      void mount().then(() => {
        render();
        respond(true);
      }, () => respond(false));
      return true;
    };
    browser.runtime.onMessage.addListener(onMessage);
    ctx.onInvalidated(() => browser.runtime.onMessage.removeListener(onMessage));

    if (demo) {
      void getAssistantVisibility().then((visible) => visible ? mount() : undefined).catch(() => {});
    }
  },
});
