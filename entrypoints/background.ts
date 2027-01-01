import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { handleProviderRequest } from '../src/providers/openai-compatible';
import { installDemoTasks } from '../src/browser/demo-task';
import { installAgent } from '../src/agent/controller';
import { openPanel } from '../src/browser/open-panel';
import { installPanelSession } from '../src/browser/panel-session';
import { installSiteAccess, webAccess } from '../src/settings/site-access';
import { installChats } from '../src/agent/chats';
import { installReminders } from '../src/agent/reminders';
import { installImport } from '../src/memory/import';
import { installModelSwitch } from '../src/settings/model-switch';
import { enableLearningByDefault } from '../src/settings/preferences';
import { openDocuments } from '../src/protocol/attachment';
import { isAssistantRequest } from '../src/protocol/assistant';
import { isBackgroundCheckRequest, type BackgroundCheckReply } from '../src/protocol/background-check';

const learningMenuId = 'opentabs-learning';
const settingsMenuId = 'opentabs-settings';

async function openAssistant(view?: 'new' | 'history'): Promise<{ opened: boolean }> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return { opened: false };

  return openPanel(tab.id, view);
}

export default defineBackground(() => {
  installDemoTasks();
  installAgent();
  installChats();
  installReminders();
  installPanelSession();
  installSiteAccess();
  installImport();
  installModelSwitch();
  void enableLearningByDefault();
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({ id: learningMenuId, title: 'Learning controls and commands', contexts: ['action'] });
    browser.contextMenus.create({ id: settingsMenuId, title: 'OpenTabs Settings', contexts: ['action'] });
  });

  browser.contextMenus.onClicked.addListener(({ menuItemId }, tab) => {
    if (menuItemId === learningMenuId && !tab?.incognito) {
      const hash = tab?.id === undefined ? '' : '#tab=' + tab.id;
      void browser.tabs.create({ url: browser.runtime.getURL('/learning.html') + hash });
    }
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
      const view = 'view' in message && (message.view === 'new' || message.view === 'history') ? message.view : undefined;
      void openAssistant(view).then(respond, () => respond({ opened: false }));
      return true;
    }

    if (sender.tab?.id === undefined || sender.frameId !== 0 || !sender.url) return;
    if (message && typeof message === 'object' && 'type' in message && message.type === 'assistant-settings' &&
        /^https?:\/\//.test(sender.url)) {
      void browser.runtime.openOptionsPage().then(() => respond(true), () => respond(false));
      return true;
    }
    if (message && typeof message === 'object' && 'type' in message && message.type === 'shortcut-open' &&
        sender.tab.active && /^https?:\/\//.test(sender.url)) {
      const { id } = sender.tab;
      const url = sender.url;
      void browser.permissions.contains(webAccess).then(allowed => allowed
        ? openPanel(id, undefined, url) : { opened: false }).then(respond, () => respond({ opened: false }));
      return true;
    }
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
