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
let calls = 0;
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  if (req.url === '/result') {
    res.end();
    return done.resolve(JSON.parse(body));
  }
  if (req.url === '/v1/chat/completions') {
    calls++;
    const message = { tool_calls: [{ function: { name: 'attach', arguments: { label: 'Resume' } } }] };
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }));
  }
  res.writeHead(200, { 'Content-Type': 'text/html' }).end('<label>Resume<input type="file"></label>');
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
let child;
let timer;
try {
  await cp('.output/firefox-mv3', dir, { recursive: true });
  const path = join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  const grants = manifest.browser_specific_settings.gecko.data_collection_permissions;
  grants.required.push(...grants.optional);
  delete grants.optional;
  const bundle = await build({ configFile: false, logLevel: 'error', build: {
    write: false, lib: { entry: 'src/documents/index.ts', name: 'library', formats: ['iife'] },
  } });
  await writeFile(join(dir, 'library.js'), bundle[0].output[0].code);
  manifest.background.scripts.push('library.js', 'driver.js');
  manifest.content_scripts = [{ matches: manifest.host_permissions, js: ['content-scripts/assistant.js', 'scenario.js'] }];
  await writeFile(path, JSON.stringify(manifest));
  await writeFile(join(dir, 'driver.js'), `
    const instance = crypto.randomUUID();
    browser.runtime.onMessage.addListener((msg, sender) => {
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
      const before = await send('fixture-instance');
      const reply = await send({ type: 'agent-start', ...task, browserMode: true, baseUrl: '${origin}/v1',
        model: 'test', chatId: crypto.randomUUID(), messages: [{ role: 'user', content: 'Attach the resume' }] });
      if (reply?.prompt?.kind !== 'attachment') return { reply };
      await new Promise(resolve => setTimeout(resolve, 45000));
      const after = await send('fixture-instance');
      const resumed = await send({ type: 'agent-next', ...task, turn: reply.turn, answer: reply.prompt.attachment.files[0].id });
      return { before, after, resumed, files: document.querySelector('input').files.length };
    })().catch(error => ({ error: String(error) })).then(value =>
      fetch('/result', { method: 'POST', body: JSON.stringify(value) }));`);
  child = spawn('node_modules/.bin/web-ext', ['run', '--source-dir', dir, '--firefox', process.env.FIREFOX_BIN ?? 'firefox',
    '--no-reload', '--args=-headless'], { stdio: 'inherit' });
  child.once('exit', () => done.reject(Error('Firefox exited')));
  timer = setTimeout(() => done.reject(Error('Firefox fixture timed out, calls=' + calls)), 90000);
  const result = await done.promise;
  console.log(result);
  assert.ok(result.before && result.after && result.before !== result.after);
  assert.match(result.resumed.error, /interrupted/);
  assert.equal(result.files, 0);
  assert.equal(calls, 1);
} finally {
  clearTimeout(timer);
  child?.kill('SIGINT');
  server.close();
  await rm(dir, { recursive: true, force: true });
}
