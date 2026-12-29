import { browser } from 'wxt/browser';
import type { AgentReply, AgentRequest } from '../protocol/agent';
import { trace } from '../agent/diagnostics';

// Ordinary HTTP tabs do not always expose randomUUID in the isolated world.
export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (slot) => {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0]!;
    return (slot === 'x' ? byte & 15 : (byte & 3) | 8).toString(16);
  });
}
export const documentKey = newId();

export async function agentMessage(request: AgentRequest, stillRunning?: () => boolean): Promise<AgentReply> {
  const pageUrl = location.href;
  try {
    const response = await browser.runtime.sendMessage({ ...request, pageUrl });
    if (response && typeof response === 'object' &&
        ('turn' in response || 'text' in response || 'error' in response || 'offer' in response)) {
      return response;
    }
  } catch {
    // Navigation and worker suspension can close the response channel.
  }
  trace('panel.channel', { reason: 'no-reply', tool: request.type });
  if (request.type === 'agent-start' && !request.reconnect && stillRunning?.() && location.href === pageUrl) {
    return agentMessage({ ...request, reconnect: true });
  }
  return { error: 'Task interrupted. Review the page before retrying.' };
}
