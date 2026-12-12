import { browser } from 'wxt/browser';
import type { AssistantReply, AssistantRequest } from '../protocol/assistant';

export async function requestAssistant(request: AssistantRequest): Promise<AssistantReply> {
  try {
    return await browser.runtime.sendMessage(request) ?? { error: 'The OpenTabs background did not respond.' };
  } catch {
    return { error: 'Could not reach the OpenTabs background. Reload the page and try again.' };
  }
}
