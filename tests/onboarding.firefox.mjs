// Run after npm run build:firefox with FIREFOX_BIN set to a Firefox or Zen binary.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = await mkdtemp(join(tmpdir(), 'opentabs-setup-firefox-'));
const extension = join(root, 'extension');
const finished = Promise.withResolvers();
const server = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/result') return res.writeHead(404).end();
  let body = '';
  for await (const chunk of req) body += chunk;
  res.end();
  finished.resolve(body);
}).listen(0, '127.0.0.1');
await once(server, 'listening');

async function scenario(resultUrl) {
  async function until(check) {
    for (let i = 0; i < 100; i++) {
      const value = check();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(`Setup check timed out at ${location.hash}: ${check}`);
  }
  const button = (label) => until(() => [...document.querySelectorAll('#onboarding button')]
    .find(button => button.textContent.trim() === label && !button.disabled));
  const title = (label) => until(() => document.querySelector('#onboarding h3')?.textContent === label);

  try {
    if (!sessionStorage.getItem('setup-reload')) {
      await title('Connect a provider');
      (await button('Skip for now')).click();
      await title('Choose voice or chat and set your shortcut');
      sessionStorage.setItem('setup-reload', '1');
      location.reload();
      return;
    }
    await title('Choose voice or chat and set your shortcut');
    await button('Provider skipped');
    (await button('Sample')).click();
    await title('Try a sample task');
    (await button('Fill sample form')).click();
    await until(() => document.querySelector('#onboarding [role="status"]')?.textContent === 'Both practice fields were filled and checked.');
    const fields = Array.from(document.querySelectorAll('#onboarding fieldset input'), input => input.value);
    (await button('Learning')).click();
    const memory = await until(() => document.querySelector('#onboarding a[href="#memory"]'));
    memory.click();
    await until(() => location.hash === '#memory' && document.querySelector('#memory h2')?.textContent === 'Memories');
    (await button('Documents')).click();
    const documents = await until(() => document.querySelector('#onboarding a[href="#documents"]'));
    documents.click();
    await until(() => location.hash === '#documents' && document.querySelector('#documents h2')?.textContent === 'Documents');
    const { openAiCompatibleProvider } = await browser.storage.local.get('openAiCompatibleProvider');
    const { origins } = await browser.permissions.getAll();
    await fetch(resultUrl, { method: 'POST', body: JSON.stringify({ fields, providerSaved: !!openAiCompatibleProvider, origins }) });
  } catch (error) {
    await fetch(resultUrl, { method: 'POST', body: JSON.stringify({ error: String(error) }) });
  }
}

let child;
let timer;
try {
  await cp('.output/firefox-mv3', extension, { recursive: true });
  const manifestPath = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  manifest.background.scripts.push('setup-start.js');
  await writeFile(manifestPath, JSON.stringify(manifest));
  await writeFile(join(extension, 'setup-start.js'), `
    browser.runtime.onInstalled.addListener(async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      if (tab?.id !== undefined) await browser.tabs.update(tab.id, { url: browser.runtime.getURL('/options.html#onboarding') });
    });`);
  const optionsPath = join(extension, 'options.html');
  const options = await readFile(optionsPath, 'utf8');
  await writeFile(optionsPath, options.replace('</head>', '<script defer src="/setup-test.js"></script></head>'));
  await writeFile(join(extension, 'setup-test.js'),
    `(${scenario.toString()})('http://127.0.0.1:${server.address().port}/result');`);

  child = spawn('node_modules/.bin/web-ext', ['run', '--source-dir', extension,
    '--firefox', process.env.FIREFOX_BIN ?? 'firefox', '--no-config-discovery', '--no-reload', '--no-input', '--args=-headless'],
  { stdio: 'inherit' });
  child.once('error', finished.reject);
  child.once('exit', code => finished.reject(Error(`Firefox exited before reporting results (${code})`)));
  timer = setTimeout(() => finished.reject(Error('Firefox setup fixture did not report results')), 90000);
  const result = JSON.parse(await finished.promise);
  assert.equal(result.error, undefined, result.error);
  assert.deepEqual(result.fields, ['Alex Example', 'alex@example.test']);
  assert.equal(result.providerSaved, false);
  assert.deepEqual(new Set(result.origins), new Set(['http://127.0.0.1/*', 'http://localhost/*']));
  console.log('Firefox setup guide passed, including reload, offline sample, and Settings destinations.');
} finally {
  clearTimeout(timer);
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGINT');
    await exited;
  }
  server.close();
  await rm(root, { recursive: true, force: true });
}
