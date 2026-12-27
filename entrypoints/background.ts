import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { handleProviderRequest } from '../src/providers/openai-compatible';
import { installDemoTasks } from '../src/browser/demo-task';
import { installAgent } from '../src/agent/controller';
import { openDocuments } from '../src/protocol/attachment';
import { isAssistantRequest, openAssistantMessage } from '../src/protocol/assistant';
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
  installDemoTasks();
  installAgent();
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
    const documents = openDocuments.safeParse(message).data;
    if (documents && /^https?:\/\//.test(sender.url)) {
      if (sender.tab.incognito) {
        respond({ privateTab: true });
        return;
      }
      const url = new URL(browser.runtime.getURL('/options.html'));
      if (documents.ticket) url.hash = `documents/${sender.tab.id}/${documents.ticket}/${sender.documentId ?? ''}`;
      const opening = documents.ticket
        ? browser.tabs.create({ url: url.href }).catch(() => browser.runtime.openOptionsPage())
        : browser.runtime.openOptionsPage();
      void opening.then(() => respond({ opened: true }), () => respond({ opened: false }));
      return true;
    }
    if (!/^https?:\/\//.test(sender.url) || !isAssistantRequest(message) || message.type === 'chat') return;
    void handleProviderRequest(message).then(respond, () => respond({ error: 'Could not read provider settings.' }));
    return true;
  });
});
