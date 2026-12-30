import { browser } from 'wxt/browser';

export type Ping = { documentKey: string; url: string };

// Resolves to undefined when no OpenTabs document answers, and "busy" when the page is too slow to tell.
export async function ping(tabId: number): Promise<Ping | 'busy' | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reply = await Promise.race([
    browser.tabs.sendMessage(tabId, { type: 'agent-ping' }, { frameId: 0 }).catch(() => undefined),
    new Promise<'busy'>(resolve => { timer = setTimeout(() => resolve('busy'), 1000); }),
  ]);
  clearTimeout(timer);
  if (reply === 'busy') return reply;
  return typeof reply?.documentKey === 'string' && typeof reply.url === 'string' ? reply : undefined;
}

// Firefox keeps a page it left in memory, so a reply from it may never settle. Stop waiting once
// another document has taken its place, or the task was stopped.
export async function sendToDocument(tabId: number, documentKey: string, message: unknown, signal: AbortSignal) {
  let done = false;
  const reply = browser.tabs.sendMessage(tabId, message, { frameId: 0 }).finally(() => { done = true; });
  async function replaced() {
    let misses = 0;
    for (const end = Date.now() + 30_000; !done && Date.now() < end;) {
      await new Promise(resolve => setTimeout(resolve, 150));
      if (done || signal.aborted) return;
      const here = await ping(tabId);
      misses = here === 'busy' || here?.documentKey === documentKey ? 0 : misses + 1;
      if (misses >= 2) return;
    }
  }
  return Promise.race([reply, replaced()]);
}
