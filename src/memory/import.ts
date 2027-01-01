import { browser } from 'wxt/browser';
import { z } from '../protocol/schema';
import { learningScope } from '../settings/learning';
import { trace } from '../agent/diagnostics';
import { importPrompt, importSources, parsePreferences } from './import-prompt';

const source = z.enum(['chatgpt', 'claude']);
const job = z.object({ source, code: z.string(), tabId: z.number(), until: z.number() });
export const importReview = z.object({ source, items: z.array(z.string().max(200)).max(25) });
const message = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('import-start'), source }),
  z.strictObject({ type: z.literal('import-task') }),
  z.strictObject({ type: z.literal('import-captured'), text: z.string().max(8000) }),
  z.strictObject({ type: z.literal('import-cancel') }),
]);
const script = '/content-scripts/capture.js';

async function current() {
  const { importJob } = await browser.storage.session.get('importJob');
  const found = job.safeParse(importJob).data;
  return found && found.until > Date.now() ? found : undefined;
}

const onSource = (url: string | undefined, name: keyof typeof importSources) =>
  !!url && URL.canParse(url) && new URL(url).origin === new URL(importSources[name].url).origin;

// The settings button is the user's approval to send this one prompt to the chosen service.
async function start(name: keyof typeof importSources) {
  const { url, origins } = importSources[name];
  if (!await learningScope({ url, privateTab: false })) return { error: 'Learning is paused or blocked for this source.' };
  if (!await browser.permissions.contains({ origins: [...origins] })) return { error: 'Site access was not granted.' };
  const tab = await browser.tabs.create({ url });
  const code = Array.from(crypto.getRandomValues(new Uint8Array(3)), byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
  await browser.storage.session.set({ importJob: { source: name, code, tabId: tab.id!, until: Date.now() + 600_000 }, importReview: null });
  trace('import.started', { tab: tab.id });
  return { started: true };
}

export function installImport() {
  browser.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.status !== 'complete') return;
    void current().then(task => {
      if (task?.tabId !== tabId || !onSource(tab.url, task.source)) return;
      return browser.scripting.executeScript({ target: { tabId }, files: [script] });
    }).catch(() => trace('import.blocked', { tab: tabId }));
  });
  browser.tabs.onRemoved.addListener(tabId => {
    void current().then(task => { if (task?.tabId === tabId) return browser.storage.session.set({ importJob: null }); });
  });
  browser.runtime.onMessage.addListener((raw, sender, respond) => {
    const request = sender.id === browser.runtime.id ? message.safeParse(raw).data : undefined;
    if (!request) return;
    const settings = sender.url?.split('#')[0] === browser.runtime.getURL('/options.html');
    void (async () => {
      if (request.type === 'import-start') return settings ? start(request.source) : undefined;
      const task = await current();
      if (request.type === 'import-cancel' && (settings || (task && sender.tab?.id === task.tabId))) {
        await browser.storage.session.set({ importJob: null });
        return true;
      }
      if (!task || sender.tab?.id !== task.tabId || sender.frameId !== 0 || !onSource(sender.url, task.source)) return;
      if (!sender.url || !await learningScope({ url: sender.url, privateTab: sender.tab.incognito })) {
        await browser.storage.session.set({ importJob: null });
        return;
      }
      if (request.type === 'import-task') return { prompt: importPrompt(task.code), code: task.code };
      if (request.type !== 'import-captured') return;
      const items = parsePreferences(request.text);
      await browser.storage.session.set({ importJob: null, importReview: { source: task.source, items } });
      trace('import.captured', { tab: task.tabId, count: items.length });
      await browser.runtime.openOptionsPage();
      return true;
    })().then(result => respond(result ?? null), () => respond({ error: 'Import failed. Paste the answer instead.' }));
    return true;
  });
}
