import { browser } from 'wxt/browser';
import { openAssistantMessage } from '../protocol/assistant';
import { trace } from '../agent/diagnostics';

export async function openPanel(tabId: number, view?: 'new' | 'history', destination?: string, restore = false) {
  async function openInTab() {
    return await browser.tabs.sendMessage(tabId, { ...openAssistantMessage, view, destination, restore }, { frameId: 0 }) === true;
  }

  try {
    const opened = await openInTab().catch(() => false);
    if (opened) return { opened };
    await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/assistant.js'] });
    return { opened: await openInTab() };
  } catch {
    trace('panel.open', { tab: tabId, reason: 'restricted-or-no-access' });
    return { opened: false };
  }
}
