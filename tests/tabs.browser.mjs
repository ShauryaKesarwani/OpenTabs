// Run after both builds. Set CHROMIUM_BIN or FIREFOX_BIN for the disposable browser.
// The test copy has only synthetic sites, a loopback provider and pre-granted access.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { appendFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const firefox = process.argv[2] === 'firefox';
const dir = await mkdtemp(join(tmpdir(), 'opentabs-tabs-'));
const done = Promise.withResolvers();
const calls = [];
const actions = [['tabs', {}], ['tabs', { offset: 9 }], ...['Media', 'Draft', 'Report', 'Article'].map(query => ['discard_tab', { query }])];
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  if (req.url === '/result') {
    res.end();
    return done.resolve(JSON.parse(body));
  }
  if (req.url === '/v1/chat/completions') {
    const { messages } = JSON.parse(body);
    let message = { content: 'Finished' };
    if (!messages[0].content.startsWith('Name this conversation')) {
      const action = actions[calls.length];
      calls.push(messages.at(-1).content);
      if (action) message = { tool_calls: [{ function: { name: action[0], arguments: action[1] } }] };
    }
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }));
  }
  const content = req.url === '/Draft' ? '<textarea>Local draft</textarea>' : req.url === '/Media' ? '<video muted></video>' : '<p>Static</p>';
  res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>' + req.url.slice(1) + '</title>' + content);
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const profile = await mkdtemp(join(tmpdir(), 'opentabs-tabs-profile-'));
let child, timer;
try {
  await cp('.output/' + (firefox ? 'firefox' : 'chrome') + '-mv3', dir, { recursive: true });
  const path = join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  manifest.permissions.push('tabs');
  delete manifest.optional_permissions;
  if (firefox) {
    const grants = manifest.browser_specific_settings.gecko.data_collection_permissions;
    grants.required.push(...grants.optional);
    delete grants.optional;
  }
  manifest.content_scripts = [{ matches: ['http://127.0.0.1/Current'], js: ['content-scripts/assistant.js', 'scenario.js'] }];
  await writeFile(path, JSON.stringify(manifest));
  await appendFile(join(dir, 'background.js'), `
    ;(async () => {
      const api = ${firefox ? 'browser' : 'chrome'};
      api.runtime.onMessage.addListener((msg, sender, respond) => {
        if (msg !== 'fixture-key') return;
        api.tabs.sendMessage(sender.tab.id, { type: 'agent-ping' }).then(respond);
        return true;
      });
      if ((await api.storage.local.get('initialized')).initialized) return;
      await api.storage.local.set({ initialized: true, openAiCompatibleProvider: {
        model: 'test', apiKey: '', baseUrl: '${origin}/v1' } });
      for (const name of ['Article', 'Draft', 'Media', 'ReportOne', 'ReportTwo', 'Three', 'Four', 'Five', 'Six', 'Seven']) {
        const tab = await api.tabs.create({ url: '${origin}/' + name, active: false });
        while ((await api.tabs.get(tab.id)).status !== 'complete' || (await api.tabs.get(tab.id)).url !== '${origin}/' + name) await new Promise(r => setTimeout(r, 50));
      }
      await api.tabs.create({ url: '${origin}/Current' });
    })().catch(error => fetch('${origin}/result', { method: 'POST', body: JSON.stringify({ error: String(error) }) }));`);
  await writeFile(join(dir, 'scenario.js'), `
    (async () => {
      const send = msg => ${firefox ? 'browser' : 'chrome'}.runtime.sendMessage(msg);
      const { documentKey } = await send('fixture-key');
      const task = { documentKey, taskId: crypto.randomUUID(), pageUrl: location.href };
      const question = await send({ type: 'agent-start', ...task, browserMode: true, baseUrl: '${origin}/v1',
        model: 'test', chatId: crypto.randomUUID(), messages: [{ role: 'user', content: 'Unload Media, Draft and Report.' }] });
      if (question?.prompt?.kind !== 'question' || !question.prompt.text.includes('Several tabs')) return { question };
      const reply = await send({ type: 'agent-next', ...task, turn: question.turn, answer: 'Article' });
      if (reply?.prompt?.kind !== 'approval' || !reply.prompt.text.includes('Article')) return { reply };
      const result = await send({ type: 'agent-next', ...task, turn: reply.turn, answer: 'Unload once' });
      return { reply, result };
    })().catch(error => ({ error: String(error) })).then(value =>
      fetch('/result', { method: 'POST', body: JSON.stringify(value) }));`);
  if (firefox) {
    child = spawn('node_modules/.bin/web-ext', ['run', '--source-dir', dir, '--firefox', process.env.FIREFOX_BIN ?? 'firefox',
      '--no-reload', '--args=-headless'], { stdio: 'inherit' });
  } else {
    // Launch directly. Attaching a debugger can prevent Chromium from discarding.
    child = spawn(process.env.CHROMIUM_BIN ?? 'chromium', [
      '--headless=new', '--disable-background-networking', '--no-first-run', '--no-default-browser-check',
      ...(process.env.CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
      `--user-data-dir=${profile}`, `--disable-extensions-except=${dir}`, `--load-extension=${dir}`, 'about:blank',
    ], { stdio: 'ignore' });
  }
  child.once('error', done.reject);
  child.once('exit', () => done.reject(Error('Browser exited')));
  timer = setTimeout(() => done.reject(Error('Tab test timed out')), 120000);
  const result = await done.promise;
  assert.equal(result.reply?.prompt?.destination, origin, JSON.stringify(result));
  assert.equal(result.result?.text, 'Finished', JSON.stringify(result));
  assert.equal(calls.length, 7);
  assert.deepEqual(calls.map(text => text.match(/"tabId":/g)?.length ?? 0), [9, 9, 1, 0, 0, 0, 0]);
  assert.doesNotMatch(calls[0], /"title":"Current"/);
  assert.match(calls[0], /page .*title "Current"/);
  assert.match(calls[1], /"nextOffset":9/);
  assert.match(calls[3], /contains media/);
  assert.match(calls[4], /unsaved work/);
  assert.match(calls[6], /"discarded":true/);
  console.log('Verified tab limit, paging, protected media and drafts, clarification, approval and native discard.');
} catch (error) {
  console.error(calls);
  throw error;
} finally {
  clearTimeout(timer);
  if (child?.pid && child.exitCode === null && !child.signalCode) {
    const exited = once(child, 'exit');
    child.kill(firefox ? 'SIGINT' : 'SIGTERM');
    await exited;
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  server.close();
  await rm(dir, { recursive: true, force: true });
}
