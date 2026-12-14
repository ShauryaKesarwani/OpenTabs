import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { handleProviderRequest } from '../src/providers/openai-compatible';
import { runDemoForm } from '../src/browser/demo-task';
import { isAssistantRequest, openAssistantMessage } from '../src/protocol/assistant';
import { isDemoFixture, isDemoMessage, startDemoForm } from '../src/protocol/demo-form';
import { isBackgroundCheckRequest, type BackgroundCheckReply } from '../src/protocol/background-check';

const settingsMenuId = 'opentabs-settings';

async function openAssistant(): Promise<{ opened: boolean }> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return { opened: false };

  const tabId = tab.id;
  async function openInTab() {
    return await browser.tabs.sendMessage(tabId, openAssistantMessage, { frameId: 0 }) === true;
  }

  try {
    const opened = await openInTab().catch(() => false);
    if (opened) return { opened };
    await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/assistant.js'] });
    return { opened: await openInTab() };
  } catch {
    return { opened: false };
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({ id: settingsMenuId, title: 'OpenTabs Settings', contexts: ['action'] });
  });

  browser.contextMenus.onClicked.addListener(({ menuItemId }) => {
    if (menuItemId === settingsMenuId) void browser.runtime.openOptionsPage().catch(console.error);
  });

  browser.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    if (sender.id !== browser.runtime.id) return;
    if (isBackgroundCheckRequest(message)) {
      const reply: BackgroundCheckReply = { type: 'background-ready' };
      respond(reply);
      return;
    }

    if (sender.url === browser.runtime.getURL('/popup.html') && message && typeof message === 'object' &&
        'type' in message && message.type === 'launch-assistant') {
      void openAssistant().then(respond, () => respond({ opened: false }));
      return true;
    }

    if (sender.tab?.id === undefined || sender.frameId !== 0 || !sender.url) return;
    if (isDemoMessage(message, startDemoForm.type)) {
      if (!isDemoFixture(sender.url)) return;
      void runDemoForm(sender.tab.id, sender.documentId).then(respond);
      return true;
    }
    if (!/^https?:\/\//.test(sender.url) || !isAssistantRequest(message)) return;
    void handleProviderRequest(message).then(respond, () => respond({ error: 'Could not read provider settings.' }));
    return true;
  });
});
