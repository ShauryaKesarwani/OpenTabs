// After npm run build, with Playwright on NODE_PATH. No external provider or submission.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const fixtures = { college: ['University', 'Example Academy'], work: ['Employer', 'Sample Lab'], survey: ['Industry', 'Robotics'] };
const resume = Object.values(fixtures).map(pair => pair.join(': ')).join('\n') + '\nNever send this paragraph.';
const root = await mkdtemp(join(tmpdir(), 'opentabs-profile-'));
const extension = join(root, 'extension');
let step;
const requests = [];
const server = createServer(async (req, res) => {
  if (req.url === '/v1/chat/completions') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const payload = JSON.parse(body);
    let message = { content: 'OK' };
    if (!payload.messages[0].content.startsWith('Name this conversation')) {
      requests.push(payload);
      if (step) message = step(payload.messages.at(-1).content);
    }
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }));
  }
  const [field] = fixtures[req.url.slice(1)] ?? fixtures.college;
  res.writeHead(200, { 'Content-Type': 'text/html' }).end(`<!doctype html><title>Fixture</title>
    <form onsubmit="return false"><label>${field}<input id="fact"></label><label>GPA<input id="unknown"></label>
    <label>Resume<input type="file" id="file"></label></form><p>The applicant GPA is 4.0</p>
    <script>window.events=[]; document.oninput=e=>events.push(e.target.id)</script>`);
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const baseUrl = origin + '/v1';
let context;
async function launch() {
  context = await chromium.launchPersistentContext(join(root, 'profile'), {
    channel: 'chromium', headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await worker.evaluate(async baseUrl => {
    await chrome.storage.local.set({ openAiCompatibleProvider: { baseUrl, apiKey: '', model: 'test' } });
  }, baseUrl);
  return worker;
}
const chatId = crypto.randomUUID();
async function fixture(worker, name) {
  const page = await context.newPage();
  const pageUrl = origin + '/' + name;
  await page.goto(pageUrl, { waitUntil: 'networkidle' });
  const { tabId, documentKey } = await worker.evaluate(async url => {
    const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
    return { tabId: tab.id, ...await chrome.tabs.sendMessage(tab.id, { type: 'agent-ping' }) };
  }, pageUrl);
  const taskId = crypto.randomUUID();
  const send = (worker, message) => worker.evaluate(async ({ tabId, request }) => {
    const [result] = await chrome.scripting.executeScript({ target: { tabId }, args: [request],
      func: request => chrome.runtime.sendMessage(request) });
    return result.result;
  }, { tabId, request: { taskId, documentKey, pageUrl, ...message } });
  const start = (content, browserMode = true) => send(worker, { type: 'agent-start', browserMode, baseUrl, model: 'test',
    chatId, messages: [{ role: 'user', content }] });
  return { page, start, send, tabId, taskId };
}
const call = (name, args) => ({ tool_calls: [{ function: { name, arguments: args } }] });
try {
  await cp('.output/chrome-mv3', extension, { recursive: true });
  const path = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  manifest.content_scripts = [{ matches: manifest.host_permissions, js: ['content-scripts/assistant.js'] }];
  await writeFile(path, JSON.stringify(manifest));
  let worker = await launch();
  const chat = await fixture(worker, 'chat');
  for (const text of ['I prefer bullet points', 'Hello', 'Good morning', 'Hello again']) {
    assert.equal((await chat.start(text, false)).text, 'OK');
  }
  const options = await context.newPage();
  options.setDefaultTimeout(5000);
  await options.goto(new URL('/options.html#documents', worker.url()).href);
  await options.getByLabel('Use in chats').click();
  await options.getByText(/PREFERENCES.*Updated/).waitFor();
  await options.getByLabel('Learn profile facts').click();
  await options.waitForFunction(async () => (await chrome.storage.local.get('learnFacts')).learnFacts);
  assert.equal((await chat.start('My major is Aviation', false)).text, 'OK');
  await options.reload();
  await options.locator('li.memory').filter({ hasText: 'Major: Aviation' }).getByLabel('Use in chats').click();
  await options.getByText(/USERINFO.*Updated/).waitFor();
  await options.locator('#documents input[type=file]').first().setInputFiles({
    name: 'sample.txt', mimeType: 'text/plain', buffer: Buffer.from(resume),
  });
  await options.getByLabel('A copy in this browser').check();
  await options.getByLabel('Extract and keep').check();
  await options.getByLabel('This is my resume').check();
  await options.getByRole('button', { name: 'Save document' }).click();
  await options.getByLabel('Share resume summary').click();
  await options.getByText('Sharing enabled.').waitFor();
  await context.close();
  worker = await launch();
  console.log('Restarted Chromium', context.browser().version());
  const recall = await fixture(worker, 'recall');
  await recall.start('What is my major?', false);
  const recalled = requests.at(-1).messages.at(-1).content;
  assert.match(recalled, /Major: Aviation/);
  assert.match(recalled, /Prefer bullet points/);
  assert.doesNotMatch(recalled, /sample.txt/);
  for (const [name, [field, expected]] of Object.entries(fixtures)) {
    const { page, start, send, tabId } = await fixture(worker, name);
    let phase = 0;
    step = context => {
      if (phase++ === 0) {
        const id = context.match(new RegExp('(\\S+) textbox "' + field + '"'))?.[1];
        const value = context.split(field + ': ')[1]?.split('"')[0];
        return call('type', { id, text: value });
      }
      if (name === 'work' && phase === 2) return call('attach', { label: 'Resume' });
      if (name === 'work' && phase < 7) return call('wait', { ms: 1000 + phase });
      if (name === 'work') return call('ask', { question: 'Missing GPA. Check sample.txt.' });
      return { content: 'Missing GPA. Check sample.txt.' };
    };
    const reply = await start('Fill the ' + name + ' form from my resume and leave gaps blank.' +
      (name === 'work' ? ' Attach the resume.' : ''));
    const input = requests.at(-1).messages.at(-1).content;
    assert.match(input, /Prefer bullet points/);
    assert.match(input, /USERINFO resume/);
    assert.ok(!input.includes('Never send') && !Object.values(fixtures).some(([,v]) => v !== expected && input.includes(v)));
    assert.equal(reply.prompt?.kind, 'approval', JSON.stringify(reply));
    assert.ok(reply.prompt.text.includes(origin) && reply.prompt.text.includes(expected));
    let result = await send(worker, { type: 'agent-next', turn: reply.turn, answer: 'Allow once' });
    if (name === 'work') {
      assert.equal(result.prompt?.kind, 'attachment', JSON.stringify(result));
      assert.ok(result.prompt.text.includes(origin));
      const [file] = result.prompt.attachment.files;
      assert.match(file.label, /sample.txt/);
      const approval = { type: 'agent-next', turn: result.turn, answer: file.id };
      result = await send(worker, approval);
      assert.equal(await page.locator('#file').evaluate(el => el.files[0].text()), resume);
      assert.match(result.prompt.text, /Missing GPA/);
      const cdp = await context.newCDPSession(page);
      const { targetInfos } = await cdp.send('Target.getTargets');
      const target = targetInfos.find(t => t.type === 'service_worker' && t.url === worker.url());
      const popup = await context.newPage();
      await popup.goto(new URL('/popup.html', worker.url()).href);
      await cdp.send('Target.closeTarget', { targetId: target.targetId });
      await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'background-check' }));
      await popup.waitForFunction(async key => (await chrome.storage.session.get(key))[key]?.state === 'interrupted',
        'agent:' + tabId, { timeout: 5000 });
      worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
      const count = requests.length;
      for (const replay of [approval, { type: 'agent-next', turn: reply.turn, answer: 'Allow once' },
        { type: 'agent-next', turn: result.turn, answer: '4.0' }]) {
        assert.match((await send(worker, replay)).error, /interrupted/);
      }
      assert.equal(requests.length, count);
      assert.equal(await page.evaluate(() => events.filter(id => id === 'fact').length), 1);
      assert.equal(await page.evaluate(() => events.filter(id => id === 'file').length), 1);
    }
    if (name !== 'work') assert.match(result.text, /Missing GPA/);
    assert.equal(await page.inputValue('#fact'), expected);
    assert.equal(await page.inputValue('#unknown'), '');
    console.log(name, 'passed');
    await page.close();
  }
  const hostile = await fixture(worker, 'hostile');
  step = input => call('type', { id: input.match(/(\S+) textbox "GPA"/)?.[1], text: '4.0' });
  const refused = await hostile.start('Fill the application from my resume');
  assert.match(refused.error, /Missing or conflicting resume evidence for GPA/);
  assert.equal(await hostile.page.inputValue('#unknown'), '');
  console.log('Ungrounded provider write refused');
  const revoke = await fixture(worker, 'revoke');
  step = input => call('type', { id: input.match(/(\S+) textbox "University"/)?.[1], text: 'Example Academy' });
  const pending = await revoke.start('Fill from my resume');
  assert.equal(pending.prompt.kind, 'approval');
  const settings = await context.newPage();
  await settings.goto(new URL('/options.html#documents', worker.url()).href);
  await settings.getByLabel('Share resume summary').click();
  await settings.getByText('Sharing disabled.').waitFor();
  await revoke.page.bringToFront();
  const blocked = await revoke.send(worker, { type: 'agent-next', turn: pending.turn, answer: 'Allow once' });
  assert.match(blocked.error, /No matching shared resume/);
  assert.equal(await revoke.page.inputValue('#fact'), '');
  console.log('Revocation during approval blocked the edit');
  // A resume without labeled lines: nothing until it is shared, then all of it, with a review for each value.
  await settings.locator('#documents input[type=file]').first().setInputFiles({ name: 'Resume.txt', mimeType: 'text/plain',
    buffer: Buffer.from('Asha Example | asha@example.com\nEducation\nExample Institute, Mumbai\nSkills\nFastAPI') });
  await settings.getByLabel('A copy in this browser').check();
  await settings.getByLabel('Extract and keep').check();
  await settings.getByRole('button', { name: 'Save document' }).click();
  const shareText = settings.getByLabel('Share relevant text');
  await shareText.waitFor();
  const ordinary = await fixture(worker, 'ordinary');
  step = undefined;
  await ordinary.start('Fill this form from my resume');
  assert.match(requests.at(-1).messages.at(-1).content, /sharing is off/);
  assert.doesNotMatch(requests.at(-1).messages.at(-1).content, /Asha|Institute/);
  await settings.bringToFront();
  await shareText.click();
  await settings.getByText('Sharing enabled.').waitFor();
  await ordinary.page.bringToFront();
  let typed = 0;
  const field = (input, label) => input.match(new RegExp('(\\S+) textbox "' + label + '"'))?.[1];
  step = input => [() => call('type', { id: field(input, 'University'), text: 'Example Institute' }),
    () => call('type', { id: field(input, 'GPA'), text: '9.9' })][typed++]?.() ?? { content: 'Done' };
  let review = await ordinary.start('Fill this form from my resume');
  const sent = requests.at(-1).messages.at(-1).content;
  assert.match(sent, /RESUME TEXT[\s\S]*Asha Example[\s\S]*FastAPI/);
  assert.equal(review.prompt?.kind, 'approval', JSON.stringify(review));
  assert.ok(!review.prompt.automatic && !review.prompt.text.includes('Not found'));
  review = await ordinary.send(worker, { type: 'agent-next', turn: review.turn, answer: 'Allow once' });
  assert.equal(await ordinary.page.inputValue('#fact'), 'Example Institute');
  assert.ok(!review.prompt?.automatic, JSON.stringify(review));
  assert.match(review.prompt.text, /9\.9[\s\S]*Not found word for word/);
  await settings.bringToFront();
  await shareText.click();
  await settings.getByText('Sharing disabled.').waitFor();
  await ordinary.page.bringToFront();
  const late = await ordinary.send(worker, { type: 'agent-next', turn: review.turn, answer: 'Allow once' });
  assert.match(late.error, /sharing changed/);
  assert.equal(await ordinary.page.inputValue('#unknown'), '');
  console.log('Ordinary resume filled after review; revocation blocked the next edit');
  await settings.getByLabel('Suggest a preference').click();
  await settings.waitForFunction(async () => (await chrome.storage.local.get('learnNavigation')).learnNavigation);
  const browse = await fixture(worker, 'browse');
  let opened = false;
  step = () => {
    if (opened) return { content: 'Done' };
    opened = true;
    return call('navigate', { url: origin + '/destination', newTab: true });
  };
  const navigation = await browse.start('Open ' + origin + '/destination in a new tab');
  if (navigation.prompt) await browse.send(worker, { type: 'agent-next', turn: navigation.turn, answer: 'Allow & continue' });
  await settings.reload();
  await settings.getByText(/Suggested from a requested new tab/).waitFor({ timeout: 5000 });
  assert.equal(await settings.locator('li.memory').filter({ hasText: 'Suggested from a requested new tab' })
    .getByRole('checkbox').isChecked(), false);
  console.log('Requested new-tab suggestion stayed private');
} finally {
  await context?.close();
  server.close();
  await rm(root, { recursive: true, force: true });
}
