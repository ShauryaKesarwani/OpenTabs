import { browser } from 'wxt/browser';
import { isDemoFixture } from '../../src/protocol/demo-form';

export async function getShortcutSite() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !tab.url || !/^https?:\/\//.test(tab.url)) return;
  if (isDemoFixture(tab.url)) return 'fixture';

  // WebExtension host patterns cover all ports for a scheme and hostname.
  const { protocol, hostname } = new URL(tab.url);
  const site = `${protocol}//${hostname}`;
  const match = `${site}/*`;
  const id = `shortcut-${site}`;
  const [script] = await browser.scripting.getRegisteredContentScripts({ ids: [id] });
  const enabled = !!script && await browser.permissions.contains({ origins: [match] });
  return { site, match, id, tabId: tab.id, registered: !!script, enabled };
}

type Site = Exclude<Awaited<ReturnType<typeof getShortcutSite>>, undefined | 'fixture'>;

export async function toggleShortcut({ id, match, tabId, enabled, registered }: Site) {
  if (enabled) {
    // The provider may also rely on this origin permission.
    await browser.scripting.unregisterContentScripts({ ids: [id] });
    return 'Off for future visits. Reload open pages to apply.';
  }
  if (!await browser.permissions.request({ origins: [match] })) return 'Site access declined.';
  const js = ['content-scripts/assistant.js'];
  if (!registered) {
    await browser.scripting.registerContentScripts([{
      id, matches: [match], js,
      excludeMatches: ['http://127.0.0.1/opentabs-fixture.html', 'http://localhost/opentabs-fixture.html'],
    }]);
  }

  // Registration handles future navigations. Avoid restarting an existing chat.
  try {
    const target = { tabId };
    const [page] = await browser.scripting.executeScript({
      target,
      func: () => ({
        match: `${location.protocol}//${location.hostname}/*`,
        installed: !!globalThis.openTabsRemoveShortcut,
      }),
    });
    if (page?.result?.match !== match) return 'Enabled for future visits.';
    if (!page.result.installed) {
      await browser.scripting.executeScript({ target, files: ['/content-scripts/assistant.js'] });
    }
    return 'Shortcut enabled.';
  } catch {
    return 'Registered, but this page may be restricted. Try reloading it.';
  }
}
