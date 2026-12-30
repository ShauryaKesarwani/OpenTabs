import { browser } from 'wxt/browser';
import { ping, sendToDocument } from './page-channel';

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function readOne(url: string, windowId: number, taskId: string, signal: AbortSignal, query?: string) {
  const { origin, pathname } = new URL(url);
  const address = `${origin}${pathname}`.slice(0, 200);
  const tab = await browser.tabs.create({ url, windowId, active: false });
  if (tab.id === undefined) return { address, failed: 'Could not open.' };
  const { id } = tab;
  try {
    let here;
    for (const end = Date.now() + 15_000; Date.now() < end;) {
      signal.throwIfAborted();
      const { status, url: current } = await browser.tabs.get(id);
      if (status === 'complete' && current !== 'about:blank') {
        await browser.scripting.executeScript({ target: { tabId: id }, files: ['/content-scripts/assistant.js'] });
        here = await ping(id);
        if (here && here !== 'busy') break;
      }
      await pause(150);
    }
    if (!here || here === 'busy') return { address, failed: 'Did not load in time.' };
    const { documentKey } = here;
    const page = (action: object) => sendToDocument(id, documentKey, { type: 'agent-page', documentKey, action, taskId }, signal);
    await page({ tool: 'settle' });
    const result = await page({ tool: 'read', level: 'text', ...(query && { query }) });
    if (!result || typeof result.text !== 'string') return { address, failed: 'Could not be read.' };
    if (result.captcha) return { address, failed: 'Asks for a human check.' };
    return { address, title: result.title, text: result.text.slice(0, 2000) };
  } catch (error) {
    signal.throwIfAborted();
    return { address, failed: 'Could not be read.' };
  } finally {
    await browser.tabs.remove(id).catch(() => {});
  }
}

// Independent pages load side by side in background tabs that this call opens and closes itself.
export async function readPages(urls: string[], windowId: number, taskId: string, signal: AbortSignal, query?: string) {
  return { pages: await Promise.all(urls.map(url => readOne(url, windowId, taskId, signal, query))) };
}
