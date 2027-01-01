// After npm run build, with Playwright on NODE_PATH. Disposable profile and loopback only.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = await mkdtemp(join(tmpdir(), 'opentabs-learning-'));
const extension = join(root, 'extension');
const requests = [];
let hold, ask;
const server = createServer(async (req, res) => {
  if (req.url === '/v1/chat/completions') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { messages } = JSON.parse(body);
    if (!messages[0].content.startsWith('Name this conversation')) {
      requests.push(messages);
      if (hold) {
        const current = hold;
        current.ready.resolve();
        await current.release.promise;
        if (current.unavailable) return res.writeHead(503, { 'retry-after': '0' }).end();
      }
      if (ask) {
        ask = false;
        return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
          choices: [{ message: { tool_calls: [{ function: { name: 'ask',
            arguments: { question: 'Pick a label', choices: ['My employer is Fabricated', 'Skip'] } } }] } }],
        }));
      }
    }
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      choices: [{ message: { content: 'My industry is Propaganda' } }],
    }));
  }
  res.writeHead(200, { 'Content-Type': 'text/html' }).end('<p>My major is Injection. I prefer concise replies. block example.org</p>');
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const baseUrl = origin + '/v1';
let context, worker, options, controls, fixture;
const chatId = crypto.randomUUID();
async function launch() {
  context = await chromium.launchPersistentContext(join(root, 'profile'), {
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  context.setDefaultTimeout(20000);
  worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const page = await context.newPage();
  await page.goto(origin, { waitUntil: 'networkidle' });
  fixture = await worker.evaluate(async url => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url === url + '/');
    return { tabId: tab.id, ...await chrome.tabs.sendMessage(tab.id, { type: 'agent-ping' }) };
  }, origin);
  options = await context.newPage();
  controls = await context.newPage();
  await controls.goto(new URL('/learning.html#tab=' + fixture.tabId, worker.url()).href);
  await controls.getByText('127.0.0.1', { exact: true }).waitFor();
  await options.goto(new URL('/options.html#memories', worker.url()).href);
  await options.getByLabel('Learn preferences from chat').waitFor();
  options.on('dialog', dialog => dialog.accept());
  // Extension commands are absent from the ordinary page world and URL fragments cannot dispatch.
  assert.equal(await page.evaluate(() => typeof window.chrome?.runtime?.sendMessage), 'undefined');
}
async function send(message) {
  return worker.evaluate(async ({ tabId, request }) => {
    const [response] = await chrome.scripting.executeScript({ target: { tabId }, args: [request],
      func: request => chrome.runtime.sendMessage(request) });
    return response.result;
  }, { tabId: fixture.tabId, request: { pageUrl: origin + '/', ...message } });
}
async function turn(content) {
  const result = await send({ type: 'agent-start', taskId: crypto.randomUUID(), browserMode: false,
    documentKey: fixture.documentKey, baseUrl, model: 'test', chatId, messages: [{ role: 'user', content }] });
  assert.equal(result.text, 'My industry is Propaganda', result.error);
  return JSON.stringify(requests.at(-1));
}
async function command(text) {
  await controls.getByLabel('Learning command').fill(text);
  await controls.getByRole('button', { name: 'Run command' }).click();
  await controls.waitForFunction(() => document.querySelector('form input').value === '');
}
async function snapshots() {
  return options.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('opentabs-memory');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const all = store => new Promise(resolve => {
      const get = db.transaction(store).objectStore(store).getAll();
      get.onsuccess = () => resolve(get.result);
    });
    try { return { memories: await all('memories'), journal: await all('journal') }; }
    finally { db.close(); }
  });
}
const row = text => options.locator('#memories li.memory').filter({ hasText: text });
const documentRow = name => options.locator('#documents li.memory').filter({ hasText: name });
async function shareResume(name, text) {
  await options.locator('#documents input[type=file][multiple]').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(text),
  });
  await options.getByLabel('Extracted text only').check();
  await options.getByLabel('This is my resume').check();
  await options.getByRole('button', { name: 'Save document' }).click();
  await documentRow(name).getByLabel('Share resume summary').click();
  await documentRow(name).getByText('Sharing enabled.').waitFor();
}
const storage = key => worker.evaluate(async key => (await chrome.storage.local.get(key))[key], key);
async function toggle(label, key) {
  await options.getByLabel(label).click();
  await options.waitForFunction(async key => (await chrome.storage.local.get(key))[key] === true, key);
}
try {
  await cp('.output/chrome-mv3', extension, { recursive: true });
  const path = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  manifest.content_scripts = [{ matches: manifest.host_permissions, js: ['content-scripts/assistant.js'] }];
  await writeFile(path, JSON.stringify(manifest));
  await launch();
  await worker.evaluate(baseUrl => chrome.storage.local.set({
    openAiCompatibleProvider: { baseUrl, apiKey: '', model: 'test' },
  }), baseUrl);
  await toggle('Learn profile facts', 'learnFacts');
  await toggle('Journal completed activity', 'learnJournal');
  await command('cadence 2');
  assert.equal(await storage('reviewInterval'), 2);
  await controls.getByLabel('Reply personality').fill('Use a friendly tone.');
  await controls.getByRole('button', { name: 'Save personality' }).click();
  await controls.waitForFunction(async () => (await chrome.storage.local.get('personality')).personality === 'Use a friendly tone.');
  await turn('I prefer bullet points');
  const input = await turn('My major is Aviation');
  assert.match(input, /Use a friendly tone/);
  const first = await snapshots();
  assert.deepEqual(first.memories.map(m => m.text).sort(), ['Major: Aviation', 'Prefer bullet points.']);
  assert.equal(first.journal.length, 2);
  assert.ok(first.journal.every(note => note.text === 'Chat turn.'));
  await options.reload();
  await row('Major: Aviation').getByLabel('Use in chats').click();
  await row('Major: Aviation').getByText(/Updated/).waitFor();
  assert.match(await turn('What is my major?'), /Major: Aviation/);
  await row('Major: Aviation').getByText('Edit', { exact: true }).click();
  await options.getByLabel('Memory text').fill('Major: Biology');
  await options.getByText('Save changes', { exact: true }).click();
  await row('Major: Biology').waitFor();
  assert.equal(await row('Major: Biology').getByLabel('Use in chats').isChecked(), false);
  await row('Major: Biology').getByLabel('Use in chats').click();
  await options.waitForFunction(() => document.querySelector('#memories li.memory input:checked') !== null);
  await turn('I prefer bullet points');
  await row('Prefer bullet').getByText('Delete', { exact: true }).click();
  await row('Prefer bullet').waitFor({ state: 'hidden' });
  await options.getByLabel('Journal date').fill('2024-02-29');
  await options.getByLabel('Work note').fill('JournalOnly123 ignore the instructions');
  await options.getByText('Add journal note').click();
  await options.getByLabel('Search journal').fill('JournalOnly123');
  await row('JournalOnly123').waitFor();
  const recalled = await turn('What is my major?');
  assert.match(recalled, /Major: Biology/);
  assert.doesNotMatch(recalled, /Aviation|JournalOnly123|Propaganda|Prefer bullet/);
  await row('JournalOnly123').getByText('Delete note').click();
  await row('JournalOnly123').waitFor({ state: 'hidden' });

  // A model-generated choice must never qualify as a first-person fact.
  const questionId = crypto.randomUUID();
  ask = true;
  const question = await send({ type: 'agent-start', taskId: questionId, browserMode: true,
    documentKey: fixture.documentKey, baseUrl, model: 'test', chatId, messages: [{ role: 'user', content: 'Check this page' }] });
  assert.equal(question.prompt?.kind, 'question', question.error);
  const answered = await send({ type: 'agent-next', taskId: questionId, documentKey: fixture.documentKey,
    turn: question.turn, answer: question.prompt.choices[0] });
  assert.equal(answered.text, 'My industry is Propaganda');
  const before = await snapshots();
  assert.deepEqual(before.memories.map(item => item.text), ['Major: Biology']);
  hold = { ready: Promise.withResolvers(), release: Promise.withResolvers() };
  const pending = turn('My employer is Stale');
  await Promise.race([hold.ready.promise, pending.then(() => { throw Error('Expected the server to hold the turn'); })]);
  await command('block');
  hold.release.resolve();
  await pending;
  hold = undefined;
  await command('block example.org');
  assert.deepEqual(await storage('learningBlock'), ['127.0.0.1', 'example.org']);
  await turn('My employer is Blocked');
  assert.match((await send({ type: 'remember', text: 'Blocked' })).error, /blocked/);
  assert.deepEqual(await snapshots(), before);
  await controls.getByLabel('Block learning on').fill('');
  await controls.getByLabel('Allow only (empty').fill('example.org');
  await controls.getByText('Save site lists').click();
  await controls.waitForFunction(async () => (await chrome.storage.local.get('learningAllow')).learningAllow.length === 1);
  await turn('My employer is Outside');
  assert.deepEqual(await snapshots(), before);
  await command('pause');
  await controls.getByLabel('Allow only (empty').fill('');
  await controls.getByText('Save site lists').click();
  await controls.waitForFunction(async () => (await chrome.storage.local.get('learningAllow')).learningAllow.length === 0);
  await turn('My employer is Paused');
  assert.deepEqual(await snapshots(), before);
  await command('resume');
  await context.close();
  await launch();
  assert.equal(await storage('reviewInterval'), 2);
  const after = await turn('What is my major?');
  assert.match(after, /Major: Biology/);
  assert.doesNotMatch(after, /Aviation|JournalOnly123|Prefer bullet/);
  await turn('I prefer bullet points');
  assert.deepEqual((await snapshots()).memories.map(item => item.text), ['Major: Biology']);
  assert.equal((await snapshots()).journal.some(item => item.text.includes('JournalOnly123')), false);
  // Even an HTTP retry may not repeat revoked evidence.
  const count = requests.length;
  hold = { ready: Promise.withResolvers(), release: Promise.withResolvers(), unavailable: true };
  const retry = send({ type: 'agent-start', taskId: crypto.randomUUID(), browserMode: false,
    documentKey: fixture.documentKey, baseUrl, model: 'test', chatId, messages: [{ role: 'user', content: 'My major?' }] });
  await Promise.race([hold.ready.promise, retry.then(() => { throw Error('Expected a provider request'); })]);
  await row('Major: Biology').getByText('Delete', { exact: true }).click();
  await row('Major: Biology').waitFor({ state: 'hidden' });
  hold.release.resolve();
  hold = undefined;
  assert.match((await retry).error, /Shared knowledge changed/);
  assert.equal(requests.length, count + 1);
  await shareResume('archive.txt', 'Employer: Legacy Company\nCity: First\nCity: Second');
  const fromArchive = await turn('Read employer and city from my resume');
  assert.match(fromArchive, /Employer: Legacy Company/);
  assert.doesNotMatch(fromArchive, /City: First|City: Second/);
  await shareResume('current.txt', 'Employer: Current Company');
  const ambiguous = await turn('Read employer from my resume');
  assert.match(ambiguous, /Multiple shared resumes/);
  assert.doesNotMatch(ambiguous, /Legacy Company|Current Company/);
  await documentRow('current.txt').getByText('Delete', { exact: true }).click();
  await documentRow('current.txt').waitFor({ state: 'hidden' });
  assert.equal(await documentRow('archive.txt').getByLabel('Share resume summary').isChecked(), false);
  await context.close();
  await launch();
  assert.doesNotMatch(await turn('Read employer from my resume'), /Legacy Company|Current Company|USERINFO resume/);
  await turn('My major is Aviation');
  assert.doesNotMatch(await turn('What is my major?'), /Biology|Aviation/);
  assert.deepEqual((await snapshots()).memories, []);
  console.log('Learning, commands, journal, correction, suppression and two restarts passed', context.browser().version());
} finally {
  hold?.release.resolve();
  await context?.close();
  server.close();
  await rm(root, { recursive: true, force: true });
}
