// npm run build:firefox, then FIREFOX_BIN=/path/to/firefox node tests/suspension.firefox.mjs
// A disposable extension copy drives the real background and content scripts on loopback.
import assert from 'node:assert/strict';
import { build } from 'vite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'opentabs-event-'));
const done = Promise.withResolvers();
const toolbar = process.argv.includes('--toolbar');
let calls = 0;
let image;
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  if (req.url === '/result') {
    res.end();
    return done.resolve(JSON.parse(body));
  }
  if (req.url === '/v1/chat/completions') {
    const { messages } = JSON.parse(body);
    const picture = messages.find(m => Array.isArray(m.content))?.content[1].image_url.url;
    if (picture || messages[0].content.startsWith('Name this conversation')) {
      if (picture) { image = picture; calls++; }
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        choices: [{ message: { content: 'Done' } }],
      }));
    }
    calls++;
    const message = { tool_calls: [{ function: { name: 'attach', arguments: { label: 'Resume' } } }] };
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }));
  }
  res.writeHead(200, { 'Content-Type': 'text/html' }).end('<label>Resume<input type="file" style="background:tomato;width:250px;height:64px"></label>');
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
let child;
let timer;
try {
  await cp('.output/firefox-mv3', dir, { recursive: true });
  const path = join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  manifest.host_permissions = ['<all_urls>'];
  // The optional interactive run uses the real browser action for activeTab.
  if (toolbar) delete manifest.action.default_popup;
  const grants = manifest.browser_specific_settings.gecko.data_collection_permissions;
  grants.required.push(...grants.optional);
  delete grants.optional;
  const bundle = await build({ configFile: false, logLevel: 'error', build: {
    write: false, lib: { entry: 'src/documents/index.ts', name: 'library', formats: ['iife'] },
  } });
  await writeFile(join(dir, 'library.js'), bundle[0].output[0].code);
  manifest.background.scripts.push('library.js', 'driver.js');
  manifest.content_scripts = [{ matches: ['http://127.0.0.1/*'], js: ['content-scripts/assistant.js', 'scenario.js'] }];
  await writeFile(path, JSON.stringify(manifest));
  await writeFile(join(dir, 'driver.js'), `
    const instance = crypto.randomUUID();
    let clicked = false;
    browser.action.onClicked.addListener(() => { clicked = true; });
    browser.runtime.onMessage.addListener((msg, sender) => {
      if (msg === 'fixture-clicked') return Promise.resolve(clicked);
      if (msg === 'fixture-key') return browser.tabs.sendMessage(sender.tab.id, { type: 'agent-ping' });
      if (msg === 'fixture-instance') return Promise.resolve(instance);
    });
    (async () => {
      if ((await browser.storage.local.get('initialized')).initialized) return;
      await browser.storage.local.set({ initialized: true, openAiCompatibleProvider: {
        model: 'test', apiKey: '', baseUrl: '${origin}/v1' } });
      await library.saveDocument(new File(['test'], 'fixture.txt'), { mode: 'copy', text: '' });
      await browser.tabs.create({ url: '${origin}/' });
    })();`);
  await writeFile(join(dir, 'scenario.js'), `
    (async () => {
      const send = msg => browser.runtime.sendMessage(msg);
      const { documentKey } = await send('fixture-key');
      const task = { documentKey, taskId: crypto.randomUUID(), pageUrl: location.href };
      const start = (taskId, content) => send({ type: 'agent-start', ...task, taskId, browserMode: true,
        baseUrl: '${origin}/v1', model: 'test', chatId: crypto.randomUUID(), messages: [{ role: 'user', content }] });
      await new Promise(resolve => setTimeout(resolve, 500));
      if (${toolbar}) {
        document.title = 'OpenTabs screenshot check';
        document.body.append('Press Alt+Shift+O to invoke the test extension.');
        for (let i = 0; !await send('fixture-clicked'); i++) {
          if (i === 120) return { error: 'Missing toolbar gesture' };
          await new Promise(resolve => setTimeout(resolve, 250));
        }
      }
      const screenshot = crypto.randomUUID();
      const review = await start(screenshot, 'Take a screenshot');
      const preview = review?.prompt?.preview;
      const approval = { type: 'agent-next', ...task, taskId: screenshot, turn: review?.turn, answer: 'Share once' };
      let details = { denied: review?.error };
      if (preview) {
        const bitmap = await createImageBitmap(await (await fetch(preview)).blob());
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
        ctx.drawImage(bitmap, 0, 0);
        const rect = document.querySelector('input').getBoundingClientRect();
        const pixel = [...ctx.getImageData((rect.x + 15) * bitmap.width / innerWidth,
          (rect.y + 15) * bitmap.height / innerHeight, 1, 1).data];
        details = { pixel, width: bitmap.width, height: bitmap.height, preview };
        if ((await send(approval)).text !== 'Done') return { error: 'Missing image response' };
      }
      const before = await send('fixture-instance');
      const reply = await start(task.taskId, 'Attach the resume');
      if (reply?.prompt?.kind !== 'attachment') return { error: reply?.error ?? 'Missing attachment' };
      await new Promise(resolve => setTimeout(resolve, 45000));
      const after = await send('fixture-instance');
      const resumed = await send({ type: 'agent-next', ...task, turn: reply.turn, answer: reply.prompt.attachment.files[0].id });
      return { before, after, resumed, ...details, replay: preview && await send(approval),
        files: document.querySelector('input').files.length };
    })().catch(error => ({ error: String(error) })).then(value =>
      fetch('/result', { method: 'POST', body: JSON.stringify(value) }));`);
  child = spawn('node_modules/.bin/web-ext', ['run', '--source-dir', dir, '--firefox', process.env.FIREFOX_BIN ?? 'firefox',
    '--no-reload', ...(toolbar ? [] : ['--args=-headless'])], { stdio: 'inherit' });
  child.once('exit', () => done.reject(Error('Firefox exited')));
  timer = setTimeout(() => done.reject(Error('Firefox fixture timed out, calls=' + calls)), 180000);
  const result = await done.promise;
  const { preview, ...summary } = result;
  console.log(summary);
  if (toolbar || preview) {
    assert.ok(image && image === preview && image.startsWith('data:image/png;base64,'));
    const bytes = Buffer.from(image.split(',')[1], 'base64');
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [result.width, result.height]);
    assert.ok(result.width <= 1280 && result.height <= 1000);
    assert.deepEqual(result.pixel, [34, 48, 57, 255]);
    assert.match(result.replay.error, /interrupted/);
  } else {
    assert.match(result.denied, /No screenshot shared.*toolbar/);
    assert.equal(image, undefined);
  }
  assert.ok(result.before && result.after && result.before !== result.after);
  assert.match(result.resumed.error, /interrupted/);
  assert.equal(result.files, 0);
  assert.equal(calls, preview ? 2 : 1);
} finally {
  clearTimeout(timer);
  child?.kill('SIGINT');
  server.close();
  await rm(dir, { recursive: true, force: true });
}
