// Run after browser builds with node tests/form-workflows.browser.mjs chromium|firefox.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { formProvider, goals } from './fixtures/form-workflows/mock.mjs';
import { archived, current } from './fixtures/form-workflows/resumes.mjs';

const browserName = process.argv[2];
assert.ok(['chromium', 'firefox'].includes(browserName), 'Specify chromium or firefox');
const firefox = browserName === 'firefox';
const fixtureDir = new URL('./fixtures/form-workflows/', import.meta.url);
const html = await readFile(new URL('index.html', fixtureDir));
const root = await mkdtemp(join(tmpdir(), 'opentabs-form-workflows-'));
const extension = join(root, 'extension');
const cases = ['/college', '/work', '/survey'];
const completed = [];
const visited = [];
let requests = 0;
const done = Promise.withResolvers();
const provider = formProvider();
let submissions = 0;
let timer;
let child;
let context;

async function body(req) {
  let text = '';
  for await (const chunk of req) text += chunk;
  return JSON.parse(text);
}

const server = createServer(async (req, res) => {
  try {
    if (req.url === '/v1/chat/completions' && req.method === 'POST') {
      requests++;
      const message = provider.reply(await body(req));
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message }] }));
    }
    if (req.url.startsWith('/report/') && req.method === 'POST') {
      const result = await body(req);
      assert.ok(result.passed, result.stack ?? result.error ?? 'Fixture returned no result');
      const name = req.url.slice('/report'.length);
      assert.equal(name, cases[completed.length], 'Workflow result order');
      completed.push(name);
      console.log(browserName, name.slice(1), 'passed');
      res.end();
      if (completed.length === cases.length) done.resolve();
      return;
    }
    if (req.url === '/unapproved-submission') {
      submissions++;
      res.writeHead(409).end();
      done.reject(Error('Fixture received an unapproved submission'));
      return;
    }
    if (req.method === 'GET' && cases.includes(req.url)) {
      visited.push(req.url);
      return res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'",
      }).end(html);
    }
    res.writeHead(404).end();
  } catch (error) {
    res.writeHead(400).end();
    done.reject(error);
  }
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;

try {
  await cp(firefox ? '.output/firefox-mv3' : '.output/chrome-mv3', extension, { recursive: true });
  const manifestPath = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const library = await build({ configFile: false, logLevel: 'error', build: {
    write: false, lib: { entry: 'src/documents/index.ts', name: 'fixtureLibrary', formats: ['iife'] },
  } });
  await writeFile(join(extension, 'form-fixture-library.js'), library[0].output[0].code);
  await writeFile(join(extension, 'form-fixture-config.js'), 'const formFixture = ' +
    JSON.stringify({ origin, goals, current, archived }) + ';');
  for (const file of ['background', 'scenario']) {
    await cp(new URL(file + '.js', fixtureDir), join(extension, 'form-fixture-' + file + '.js'));
  }
  const driver = ['form-fixture-config.js', 'form-fixture-library.js', 'form-fixture-background.js'];
  manifest.host_permissions = ['http://127.0.0.1/*'];
  manifest.content_scripts = [{
    matches: cases.map(path => 'http://127.0.0.1' + path),
    include_globs: cases.map(path => origin + path),
    js: ['content-scripts/assistant.js', 'form-fixture-config.js', 'form-fixture-scenario.js'],
  }];
  if (firefox) {
    const grants = manifest.browser_specific_settings.gecko.data_collection_permissions;
    grants.required.push(...grants.optional);
    delete grants.optional;
    manifest.background.scripts.push(...driver);
  } else {
    const scripts = [manifest.background.service_worker, ...driver];
    manifest.background.service_worker = 'form-fixture-worker.js';
    await writeFile(join(extension, manifest.background.service_worker), 'importScripts(...' + JSON.stringify(scripts) + ');');
  }
  await writeFile(manifestPath, JSON.stringify(manifest));

  const profile = join(root, 'profile');
  timer = setTimeout(() => done.reject(Error(
    `Workflow timed out (visited ${visited.join(', ') || 'none'}, completed ${completed.join(', ') || 'none'}, ${requests} provider requests)`,
  )), 90_000);
  // A fixture may report before the automation driver finishes connecting.
  done.promise.catch(() => {});
  if (firefox) {
    child = spawn('node_modules/.bin/web-ext', ['run', '--source-dir', extension, '--firefox', process.env.FIREFOX_BIN ?? 'firefox',
      '--no-reload', '--args=-headless'], { stdio: 'inherit' });
    child.once('error', error => done.reject(error));
    child.once('exit', code => done.reject(Error('Firefox exited early with code ' + code)));
  } else {
    const { chromium } = createRequire(import.meta.url)('playwright');
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium', headless: true, executablePath: process.env.FORM_CHROMIUM_BIN,
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
    });
    console.log('Chromium', context.browser().version());
  }
  await done.promise;
  assert.deepEqual(completed, cases);
  assert.equal(submissions, 0);
  console.log(browserName, provider.verify(), 'expected mock decisions and zero submissions');
} finally {
  clearTimeout(timer);
  await context?.close();
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    const exited = once(child, 'exit');
    child.kill('SIGINT');
    await exited;
  }
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await rm(root, { recursive: true, force: true });
}
