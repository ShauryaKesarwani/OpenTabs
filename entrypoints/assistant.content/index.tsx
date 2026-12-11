import { createRoot } from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { getAssistantVisibility } from '../../src/settings/assistant-visibility';
import { FloatingAssistant } from '../../src/ui/FloatingAssistant';
import './style.css';

export default defineContentScript({
  matches: ['http://127.0.0.1/opentabs-fixture.html', 'http://localhost/opentabs-fixture.html'],
  includeGlobs: ['http://127.0.0.1:4173/opentabs-fixture.html*', 'http://localhost:4173/opentabs-fixture.html*'],
  cssInjectionMode: 'ui',
  async main(ctx) {
    const fixtureOrigins = ['http://127.0.0.1:4173', 'http://localhost:4173'];
    if (!fixtureOrigins.includes(location.origin) ||
        location.pathname !== '/opentabs-fixture.html') {
      return;
    }

    if (!(await getAssistantVisibility())) {
      return;
    }

    const ui = await createShadowRootUi(ctx, {
      name: 'opentabs-assistant',
      position: 'inline',
      anchor: 'body',
      onMount(container) {
        const root = createRoot(container);
        root.render(<FloatingAssistant />);
        return root;
      },
      onRemove(root) {
        root?.unmount();
      },
    });
    ui.mount();
  },
});
