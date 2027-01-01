// Records a real Chromium window for the README: form, youtube or screenshots.
// The model and speech service are scripted stand-ins on localhost. The browser, extension, pages and edits are real.
// Linux with Xvfb and ffmpeg, after npm run build, with Playwright on NODE_PATH:
// xvfb-run -a -s '-screen 0 1280x800x24' node scripts/record-demos.mjs form
// form uses a fictional résumé. To use your own: --resume file.pdf --answers values.json
// The JSON holds the University, Major and Skills to type. Each must appear in the résumé text OpenTabs shares.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';

const { chromium } = createRequire(import.meta.url)('playwright');
const mode = process.argv[2];
assert.ok(['form', 'youtube', 'screenshots'].includes(mode), 'Choose form, youtube or screenshots');
const option = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const resume = option('--resume') ?? 'tests/fixtures/fieldwork/Design-Resume.txt';
const answers = option('--answers') ? JSON.parse(await readFile(option('--answers'), 'utf8'))
  : { University: 'Northlake College', Major: 'Interaction Design', Skills: 'Figma, prototyping, user research' };
const media = 'docs/media';
await mkdir(media, { recursive: true });
const article = 'https://en.wikipedia.org/wiki/Red_panda';
const call = (name, args) => ({ id: crypto.randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } });
const use = (...calls) => ({ tool_calls: calls });
let origin;
let playing;
let waits = 0;

// Picks the next steps from the page the extension reports, as a model would.
function decide({ messages }) {
  if (messages[0].content.startsWith('Name this conversation')) return { content: 'OpenTabs demo' };
  const context = messages.find(item => String(item.content).startsWith('Untrusted context'))?.content ?? '';
  const goal = messages.filter(item => item.role === 'user' && !/^(Untrusted context|My settings)/.test(item.content)).at(-1)?.content ?? '';
  const url = /^page "([^"]+)"/m.exec(context)?.[1] ?? '';
  const controls = [...context.matchAll(/^(\S+) (\S+) "((?:[^"\\]|\\.)*)"(.*)$/gm)].map(([, id, role, label, details]) => ({ id, role, label, details }));
  if (/youtube/i.test(goal)) {
    if (!url.includes('youtube.com')) return use(call('navigate', { url: 'https://www.youtube.com/', newTab: true }));
    if (url.includes('/watch')) return playing === undefined ? use(call('wait', { ms: 1000 + waits++ }))
      : { content: playing ? 'Playing Hikaru Nara from Your Lie in April.' : 'I opened the video. YouTube has not started it, so check the page.' };
    const video = url.includes('/results') && controls.find(item => item.role === 'link' && !/^hikaru nara a?mv your lie in april$/i.test(item.label) &&
      /hikaru ?nara/i.test(item.label) && /your lie in april|goose house/i.test(item.label));
    if (video) return use(call('click', { id: video.id }));
    const search = controls.find(item => /textbox|combobox/.test(item.role) && /search/i.test(item.label));
    if (!url.includes('/results') && search) return use(call('type', { id: search.id, text: 'hikaru nara MV your lie in april', submit: true }));
    return use(call('wait', { ms: 1000 + waits++ }));
  }
  if (/fieldwork/i.test(goal)) {
    if (!url.includes('/fieldwork/')) return use(call('navigate', { url: origin + '/fieldwork/', newTab: true }));
    const button = name => controls.find(item => item.role === 'button' && item.label.startsWith(name));
    if (button('Start application')) return use(call('click', { id: button('Start application').id }));
    if (button('Edit details')) return { content: 'Your application is filled in and your resume is attached. Check the draft. Nothing has been submitted.' };
    const edits = Object.entries(answers).flatMap(([label, text]) => {
      const field = controls.find(item => item.label === label && !/\bfilled\b/.test(item.details));
      if (!field) return [];
      assert.ok(context.includes(text), `${label} is not in the shared résumé text`);
      return [call('type', { id: field.id, text })];
    });
    if (edits.length) return use(...edits);
    if (!context.includes('occupiedUploads')) return use(call('attach', { label: 'Resume' }));
    return use(call('click', { id: button('Review application').id }));
  }
  return { content: 'Mostly bamboo leaves and shoots. They also eat fruit, flowers, eggs and small animals.' };
}

// A quiet tone stands in for a spoken reply.
const rate = 8000;
const samples = rate * 6;
const wav = Buffer.alloc(44 + samples * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(900 * Math.sin(i / 6)), 44 + i * 2);

const server = createServer(async (req, res) => {
  const json = data => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
  let body = '';
  for await (const chunk of req) body += chunk;
  if (req.url === '/v1/audio/transcriptions') return json({ text: 'What do red pandas eat?' });
  if (req.url === '/v1/audio/speech') return res.writeHead(200, { 'Content-Type': 'audio/wav' }).end(wav);
  if (req.url === '/v1/chat/completions') {
    await new Promise(resolve => setTimeout(resolve, 400));
    return json({ choices: [{ message: decide(JSON.parse(body)) }] });
  }
  if (req.url !== '/fieldwork/') return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(await readFile('tests/fixtures/fieldwork/index.html'));
}).listen(Number(option('--port') ?? 4173), '127.0.0.1');
await once(server, 'listening');
origin = 'http://127.0.0.1:' + server.address().port;

const root = await mkdtemp(join(tmpdir(), 'opentabs-record-'));
const extension = join(root, 'extension');
const pointer = spawn('python3', ['scripts/pointer.py'], { stdio: ['pipe', 'pipe', 'inherit'] });
const moved = createInterface({ input: pointer.stdout })[Symbol.asyncIterator]();
async function mouse(x, y, click = true) {
  pointer.stdin.write(`${x} ${y}${click ? ' click' : ''}\n`);
  await moved.next();
}
const grab = ['-loglevel', 'error', '-y', '-f', 'x11grab', '-video_size', '1280x800', '-framerate', '15'];
const shot = name => execFileSync('ffmpeg', [...grab, '-draw_mouse', '0', '-i', process.env.DISPLAY, '-frames:v', '1', join(media, name)], { stdio: 'inherit' });
function record() {
  const file = join(root, 'window.mkv');
  const child = spawn('ffmpeg', [...grab, '-i', process.env.DISPLAY, '-c:v', 'libx264', '-qp', '0', '-preset', 'ultrafast', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const began = Date.now();
  return async (name, { until = Date.now(), fps = 10 } = {}) => {
    child.stdin.write('q');
    await once(child, 'exit');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-t', String((until - began) / 1000), '-i', file, '-filter_complex',
      `fps=${fps},scale=1100:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=200[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
      join(media, name)], { stdio: 'inherit' });
    console.log(`Saved ${join(media, name)}, ${((until - began) / 1000).toFixed(1)} s`);
  };
}

let context;
// The assistant lives in a closed shadow root, so it is read through the debugger and clicked with the real pointer.
async function assistant(page) {
  const cdp = await context.newCDPSession(page);
  async function panel(fn, ...args) {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const find = node => node.nodeName === 'OPENTABS-ASSISTANT' ? node : node.children?.map(find).find(Boolean);
    const shadow = find(root)?.shadowRoots?.[0];
    if (!shadow) return;
    const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
    return (await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true,
      arguments: args.map(value => ({ value })), functionDeclaration: fn.toString() })).result.value;
  }
  const text = () => panel(function () { return this.querySelector('.assistant')?.innerText; });
  async function until(check, label, ms = 30000) {
    for (const end = Date.now() + ms; Date.now() < end;) {
      const result = await check().catch(() => undefined);
      if (result) return result;
      await page.waitForTimeout(40);
    }
    throw Error(`Timed out: ${label}. Panel: ${await text().catch(() => 'gone')}`);
  }
  const box = selector => panel(function (selector) {
    const r = this.querySelector(selector)?.getBoundingClientRect();
    return r?.width && [r.x + r.width / 2, r.y + r.height / 2];
  }, selector);
  const button = label => panel(function (label) {
    const found = [...this.querySelectorAll('button')].find(b => (b.ariaLabel ?? b.textContent).trim().includes(label) && !b.disabled && b.getClientRects().length);
    const r = found?.getBoundingClientRect();
    return r && [r.x + r.width / 2, r.y + r.height / 2];
  }, label);
  async function click(find, label) {
    let last;
    const [x, y] = await until(async () => {
      const next = await find();
      const still = next && String(next) === String(last);
      last = next;
      return still && next;
    }, label);
    const chrome = await page.evaluate(() => [screenX + (outerWidth - innerWidth) / 2, screenY + outerHeight - innerHeight]);
    await mouse(chrome[0] + x, chrome[1] + y);
  }
  return { text, until, button, panel,
    press: label => click(() => button(label), label),
    says: words => until(async () => (await text())?.includes(words), words, 60000),
    async open(chat = true) {
      if (await box('textarea')) return;
      if (!await box('.character')) {
        await page.keyboard.down('ControlRight');
        await until(() => box('.character'), 'assistant');
        await page.keyboard.up('ControlRight');
      } else await click(() => box('.character'), 'character');
      if (!chat) return;
      await until(async () => await box('textarea') || await button('Type'), 'panel');
      if (!await box('textarea')) await click(() => button('Type'), 'Type');
      await until(() => box('textarea'), 'chat');
    },
    async write(words, delay = 28) {
      await click(() => box('textarea'), 'message box');
      await page.keyboard.type(words, { delay });
    } };
}

async function launch() {
  await cp('.output/chrome-mv3', extension, { recursive: true });
  const path = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  // Stands in for the access a user grants during setup. Applies to this temporary copy only.
  manifest.host_permissions = ['<all_urls>'];
  manifest.permissions.push('tabs');
  await writeFile(path, JSON.stringify(manifest));
  context = await chromium.launchPersistentContext(join(root, 'profile'), {
    channel: 'chromium', headless: false, viewport: null,
    args: ['--window-position=0,0', '--window-size=1280,800', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await worker.evaluate(async ({ baseUrl, voice }) => {
    await chrome.storage.local.set({ openAiCompatibleProvider: { baseUrl, apiKey: '', model: 'demo-model',
      ...(voice && { stt: { model: 'stt', separateEndpoint: null }, tts: { model: 'tts', voice: 'nova', separateEndpoint: null } }) } });
    while (!(await chrome.scripting.getRegisteredContentScripts()).length) await new Promise(r => setTimeout(r, 20));
  }, { baseUrl: origin + '/v1', voice: mode === 'screenshots' });
  return worker;
}

// Save the résumé through the real Documents screen before recording.
async function saveResume(worker) {
  const settings = await context.newPage();
  await settings.goto(new URL('/options.html#documents', worker.url()).href);
  await settings.locator('#documents input[type=file]').first().setInputFiles(resume);
  await settings.getByLabel('A copy in this browser').check();
  await settings.getByLabel('Extract and keep').click();
  await settings.getByLabel('Text to save').waitFor();
  await settings.getByRole('button', { name: 'Save document' }).click();
  await settings.getByLabel('Share relevant text').click();
  await settings.getByText('Sharing enabled.').waitFor();
  await settings.close();
}

try {
  const worker = await launch();
  const page = context.pages()[0];
  if (mode === 'form') await saveResume(worker);
  await page.goto(article, { waitUntil: 'load' });
  await page.bringToFront();
  // Close the browser's automation notice, which would cover the page.
  await page.waitForTimeout(1200);
  await mouse(1253, 113);
  await page.waitForTimeout(600);
  // Without a window manager the old area stays grey until the window is drawn again.
  const redraw = await context.newPage();
  await redraw.waitForTimeout(300);
  await redraw.close();
  await page.bringToFront();
  await page.waitForTimeout(500);
  await mouse(560, 560, false);
  const bot = await assistant(page);

  if (mode === 'form') {
    await bot.open();
    await page.waitForTimeout(400);
    const save = record();
    await page.waitForTimeout(700);
    const opened = context.waitForEvent('page');
    await bot.write('Open the Fieldwork internship page in a new tab and apply using the education and technical skills in my resume. Attach it too.', 18);
    await page.keyboard.press('Enter');
    await bot.press('Allow & continue');
    const tab = await opened;
    const form = await assistant(tab);
    const values = () => tab.evaluate(() => [...document.querySelectorAll('input')].map(input => input.type === 'file' ? input.files[0]?.name : input.value));
    for (let done = 1; done <= 3; done++) {
      await form.press('Allow once');
      await form.until(async () => (await values()).filter(Boolean).length === done, 'field ' + done);
    }
    await form.until(() => form.panel(function () { this.querySelector('select').focus(); return true; }), 'saved files');
    await tab.waitForTimeout(500);
    await tab.keyboard.press('ArrowDown');
    await form.until(() => form.button('Attach once'), 'attachment');
    await form.press('Attach once');
    await form.says('Nothing has been submitted');
    await tab.waitForTimeout(3000);
    console.log(await values());
    assert.deepEqual(await values(), [...Object.values(answers), basename(resume)]);
    await save('fill-form.gif');
  }

  if (mode === 'youtube') {
    await bot.open();
    await page.waitForTimeout(400);
    const save = record();
    await page.waitForTimeout(700);
    const opened = context.waitForEvent('page');
    await bot.write('Open YouTube in a new tab and play the Hikaru Nara MV from Your Lie in April');
    await page.keyboard.press('Enter');
    const tab = await opened;
    await tab.waitForURL('**/watch**', { timeout: 90000 });
    const reached = Date.now();
    playing = await tab.waitForFunction(() => document.querySelector('video')?.currentTime > 1, undefined, { timeout: 15000 }).then(() => true, () => false);
    if (playing) await tab.waitForTimeout(8000);
    else console.warn('YouTube did not play here. The recording stops as the video opens.');
    await save('youtube-song.gif', playing ? {} : { until: reached });
  }

  if (mode === 'screenshots') {
    await bot.open(false);
    await bot.until(() => bot.button('Send now'), 'listening');
    await page.waitForTimeout(900);
    shot('voice-listening.png');
    await bot.press('Send now');
    await bot.says('Mostly bamboo');
    await bot.until(() => bot.button('Interrupt'), 'speaking');
    await page.waitForTimeout(700);
    shot('voice-reply.png');
    await bot.press('Type');
    await bot.write('Where do they live, and are they endangered?');
    await page.waitForTimeout(600);
    shot('typing.png');
    console.log('Saved screenshots in ' + media);
  }
} finally {
  await context?.close();
  pointer.stdin.end();
  server.close();
  await rm(root, { recursive: true, force: true });
}
