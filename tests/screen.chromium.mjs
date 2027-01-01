// npm run build, then NODE_PATH=/path/to/node_modules node tests/screen.chromium.mjs [sample.png]
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const fixture = await readFile('tests/fixtures/screen.html');
const dir = await mkdtemp(join(tmpdir(), 'opentabs-screen-'));
const requests = [];
let reply;
const server = createServer(async (req, res) => {
  if (req.url !== '/v1/chat/completions') return res.writeHead(200, { 'Content-Type': 'text/html' }).end(fixture);
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  let message = { content: 'Done' };
  if (!body.messages[0].content.startsWith('Name this conversation')) {
    requests.push(body);
    message = reply?.(body) ?? message;
  }
  if (typeof message === 'number') return res.writeHead(message).end();
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }));
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const baseUrl = origin + '/v1';
const tool = (name, args) => ({ tool_calls: [{ function: { name, arguments: args } }] });
const image = body => body.messages.find(m => Array.isArray(m.content))?.content[1].image_url.url;
let context, worker, page, tabId, documentKey, popup;
async function launch(grant) {
  const path = join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  const matches = ['http://127.0.0.1/*'];
  manifest.host_permissions = grant ? ['<all_urls>'] : matches;
  manifest.content_scripts = [{ matches, js: ['content-scripts/assistant.js'] }];
  await writeFile(path, JSON.stringify(manifest));
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, viewport: { width: 1600, height: 1000 },
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await worker.evaluate(baseUrl => chrome.storage.local.set({ openAiCompatibleProvider: {
    baseUrl, model: 'test', apiKey: '', chatMetadata: { id: 'test', imageInput: true },
  } }), baseUrl);
  assert.equal(await worker.evaluate(() => chrome.permissions.contains({ origins: ['<all_urls>'] })), grant);
  assert.equal(await worker.evaluate(() => chrome.permissions.contains({ permissions: ['tabs'] })), false);
  popup = context.pages()[0];
  await popup.goto(new URL('/options.html', worker.url()).href);
  page = await context.newPage();
  await page.goto(origin + '/', { waitUntil: 'networkidle' });
  ({ tabId, documentKey } = await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true });
    return { tabId: tab.id, ...await chrome.tabs.sendMessage(tab.id, { type: 'agent-ping' }) };
  }));
}
function task(content = 'Take a PNG screenshot of this tab.') {
  const taskId = crypto.randomUUID();
  const chatId = crypto.randomUUID();
  const send = request => worker.evaluate(async ({ tabId, request }) => {
    const [result] = await chrome.scripting.executeScript({ target: { tabId }, args: [request],
      func: request => chrome.runtime.sendMessage(request) });
    return result.result;
  }, { tabId, request: { taskId, documentKey, pageUrl: page.url(), ...request } });
  const start = (options = {}) => send({ type: 'agent-start', browserMode: true, baseUrl, model: 'test', chatId,
    messages: [{ role: 'user', content }], ...options });
  return { start, send };
}
async function preview() {
  // Chrome permits two captures per second.
  await page.waitForTimeout(580);
  const { start, send } = task();
  const count = requests.length;
  const result = await start();
  assert.equal(result.prompt?.kind, 'approval', result.error);
  assert.equal(result.prompt.destination, baseUrl);
  assert.ok(result.prompt.text.includes(baseUrl) && result.prompt.text.includes(origin));
  assert.equal(requests.length, count, 'No initial provider call for a literal screenshot');
  const url = result.prompt.preview;
  assert.ok(url.startsWith('data:image/png;base64,'));
  const share = (answer = 'Share once') => send({ type: 'agent-next', turn: result.turn, answer });
  return { share, url, start };
}
async function restart() {
  const cdp = await context.newCDPSession(page);
  const { targetInfos } = await cdp.send('Target.getTargets');
  const target = targetInfos.find(t => t.type === 'service_worker' && t.url === worker.url());
  await cdp.send('Target.closeTarget', { targetId: target.targetId });
  await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'background-check' }));
  await popup.waitForFunction(async key => (await chrome.storage.session.get(key))[key]?.state === 'interrupted',
    'agent:' + tabId, { timeout: 8000 });
  worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await cdp.detach();
}
try {
  await cp('.output/chrome-mv3', dir, { recursive: true });
  await launch(false);
  console.log('Chromium', context.browser().version());
  const opened = context.waitForEvent('page');
  const pending = task().start();
  const grant = await opened;
  await grant.waitForURL('**/options.html#grant-screen');
  await grant.getByRole('button', { name: 'Not now' }).click();
  assert.match((await pending).error, /No screenshot shared/);
  assert.equal(requests.length, 0);
  await context.close();

  await launch(true);
  const first = await preview();
  const png = Buffer.from(first.url.split(',')[1], 'base64');
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 800]);
  assert.ok(png.length <= 1_000_000);
  const colours = await page.evaluate(async url => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d');
    ctx.drawImage(img, 0, 0);
    return Array.from(document.querySelectorAll('article > *'), element => {
      const rect = element.getBoundingClientRect();
      return [...ctx.getImageData((rect.x + 30) * img.width / innerWidth, (rect.y + 30) * img.height / innerHeight, 1, 1).data];
    });
  }, first.url);
  assert.deepEqual(colours[0], [52, 120, 218, 255]);
  assert.deepEqual(colours.slice(4), Array(4).fill([34, 48, 57, 255]));
  reply = body => image(body) ? tool('read', { level: 'text' }) : { content: 'Checked' };
  const checked = await first.share();
  assert.equal(checked.text, 'Checked', checked.error);
  assert.equal(requests.length, 2);
  assert.ok(image(requests[0]) === first.url && !image(requests[1]));
  assert.match((await first.share()).error, /interrupted/);
  assert.equal(await worker.evaluate(async () => JSON.stringify(await chrome.storage.session.get(null)).includes('data:image')), false);
  if (process.argv[2]) await writeFile(process.argv[2], png);
  console.log('Masked 1280 × 800 PNG', png.length, 'bytes, one approved send');

  reply = () => 503;
  assert.match((await (await preview()).share()).text, /HTTP 503/);
  assert.equal(requests.length, 3, 'No image retry on outage');
  assert.match((await (await preview()).share('Decline')).text, /declined/);
  const switched = await preview();
  await popup.bringToFront();
  await page.bringToFront();
  assert.match((await switched.share()).error, /interrupted|expired/);
  const routed = await preview();
  await page.evaluate(() => history.pushState({}, '', '/changed'));
  assert.match((await routed.share()).error, /interrupted|expired/);
  const revoked = await preview();
  // Required grants in the disposable manifest cannot be removed. Simulate the
  // browser reporting a removed optional host grant even if its event is delayed.
  await worker.evaluate(() => {
    const contains = chrome.permissions.contains.bind(chrome.permissions);
    chrome.permissions.contains = query => query.origins?.includes('<all_urls>') ? Promise.resolve(false) : contains(query);
    self.restorePermission = () => { chrome.permissions.contains = contains; };
  });
  assert.match((await revoked.share()).error, /expired/);
  await worker.evaluate(() => self.restorePermission());
  const changed = await preview();
  const setVision = imageInput => worker.evaluate(async imageInput => {
    const { openAiCompatibleProvider } = await chrome.storage.local.get('openAiCompatibleProvider');
    openAiCompatibleProvider.chatMetadata.imageInput = imageInput;
    await chrome.storage.local.set({ openAiCompatibleProvider });
  }, imageInput);
  await setVision(false);
  assert.match((await changed.share()).error, /interrupted|expired/);
  assert.match((await task().start()).error, /image input/);
  await setVision(true);
  const stale = await preview();
  await restart();
  assert.match((await stale.share()).error, /interrupted/);
  assert.match((await stale.start({ reconnect: true })).error, /disconnected/);
  assert.equal(requests.length, 3);
  console.log('Denial, decline, outage, tab switch, route change, mocked revocation and restart passed');

  // Lose only the reply, after the real content script has edited the field.
  reply = body => tool('type', { id: body.messages.at(-1).content.match(/(\S+) textbox "Sample"/)?.[1], text: 'blue' });
  await worker.evaluate(() => {
    const send = chrome.tabs.sendMessage.bind(chrome.tabs);
    chrome.tabs.sendMessage = async (...args) => {
      const result = await send(...args);
      if (args[1].action?.type === 'attach-once') return new Promise(() => {});
      if (args[1].action?.tool !== 'type') return result;
    };
  });
  const edit = task('Replace Sample with blue');
  const lost = await edit.start();
  assert.match(lost.error, /did not confirm/);
  assert.equal(await page.evaluate(() => edits), 1);
  assert.equal(requests.length, 4);
  console.log('No replay after an unacknowledged edit');

  // Interrupt an approved attachment after its input event but before the worker
  // receives the acknowledgement. No form submission or network upload exists.
  await popup.goto(new URL('/options.html#documents', worker.url()).href);
  await popup.locator('#documents input[type=file]').first().setInputFiles({
    name: 'tile.txt', mimeType: 'text/plain', buffer: Buffer.from('blue'),
  });
  await popup.getByLabel('A copy in this browser').check();
  await popup.getByRole('button', { name: 'Save document' }).click();
  await popup.getByRole('button', { name: 'Save document' }).waitFor({ state: 'hidden' });
  await page.bringToFront();
  await page.evaluate(() => {
    const field = document.createElement('input');
    field.type = 'file';
    field.ariaLabel = 'Tile';
    field.onchange = () => { window.changes = (window.changes ?? 0) + 1; };
    document.body.prepend(field);
  });
  reply = () => tool('attach', { label: 'Tile' });
  const upload = task('Attach a file to Tile');
  const review = await upload.start();
  assert.equal(review.prompt?.kind, 'attachment', review.error);
  const approve = () => upload.send({ type: 'agent-next', turn: review.turn, answer: review.prompt.attachment.files[0].id });
  const interrupted = approve().catch(() => undefined);
  await page.waitForFunction(() => window.changes === 1, undefined, { timeout: 8000 });
  assert.equal(await popup.evaluate(async key => (await chrome.storage.session.get(key))[key].state, 'agent:' + tabId), 'before:attach');
  await restart();
  await interrupted;
  assert.match((await approve()).error, /interrupted/);
  assert.match((await upload.start({ reconnect: true })).error, /disconnected/);
  assert.equal(await page.evaluate(() => window.changes), 1);
  assert.equal(await page.locator('input[type=file]').evaluate(el => el.files[0].text()), 'blue');
  assert.equal(requests.length, 5);
  console.log('No replay after worker termination during attachment');
} finally {
  await context?.close();
  server.close();
  await rm(dir, { recursive: true, force: true });
}
