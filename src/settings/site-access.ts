import { browser } from 'wxt/browser';

export const webAccess = { origins: ['https://*/*', 'http://*/*'] };
const id = 'web-shortcut';
const file = 'content-scripts/shortcut.js';

// Permission prompts may close the toolbar. Finish registration in the background.
export function installSiteAccess() {
  let queue = Promise.resolve();
  function sync() {
    queue = queue.then(async () => {
      const [registered] = await browser.scripting.getRegisteredContentScripts({ ids: [id] });
      const enabled = await browser.permissions.contains(webAccess);
      if (!enabled && registered) await browser.scripting.unregisterContentScripts({ ids: [id] });
      if (enabled && !registered) {
        await browser.scripting.registerContentScripts([{ id, matches: webAccess.origins, js: [file] }]);
        const tabs = await browser.tabs.query({ active: true });
        for (const tab of tabs) {
          if (!tab.id || tab.incognito || !tab.url || !/^https?:\/\//.test(tab.url)) continue;
          await browser.scripting.executeScript({ target: { tabId: tab.id }, files: [`/${file}`] }).catch(() => {});
        }
      }
    }).catch(() => console.warn('OpenTabs could not register the web shortcut.'));
  }
  browser.permissions.onAdded.addListener(sync);
  browser.permissions.onRemoved.addListener(sync);
  sync();
}
