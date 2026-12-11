import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { isBackgroundCheckRequest, type BackgroundCheckReply } from '../src/protocol/background-check';

const settingsMenuId = 'opentabs-settings';

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({
      id: settingsMenuId,
      title: 'OpenTabs Settings',
      contexts: ['action'],
    });
  });

  browser.contextMenus.onClicked.addListener(({ menuItemId }) => {
    if (menuItemId === settingsMenuId) {
      void browser.runtime.openOptionsPage().catch(console.error);
    }
  });

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id || !isBackgroundCheckRequest(message)) {
      return;
    }

    const reply: BackgroundCheckReply = { type: 'background-ready' };
    sendResponse(reply);
  });
});
