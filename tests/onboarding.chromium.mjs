// Run after npm run build with Playwright on NODE_PATH.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = await mkdtemp(join(tmpdir(), 'opentabs-setup-'));
const extension = join(root, 'extension');
const profile = join(root, 'profile');
const requests = [];
const server = createServer((req, res) => {
  requests.push({ path: req.url, authorized: !!req.headers.authorization });
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ data: [{ id: 'fixture-model' }] }));
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;

function launch() {
  return chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true, executablePath: process.env.CHROMIUM_BIN,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
}

let context;
try {
  await cp('.output/chrome-mv3', extension, { recursive: true });
  const manifestPath = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  await writeFile(manifestPath, JSON.stringify(manifest));

  context = await launch();
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const page = context.pages()[0];
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    const request = chrome.permissions.request.bind(chrome.permissions);
    chrome.permissions.request = (permissions) => {
      window.requestedPermissions = permissions;
      return permissions.origins?.includes('<all_urls>') ? Promise.resolve(false) : request(permissions);
    };
    chrome.tabs.create = async ({ url }) => { window.requestedTab = url; };
  });
  await page.goto(new URL('/popup.html', worker.url()).href);
  await page.getByRole('button', { name: 'Setup guide', exact: true }).click();
  const setupUrl = new URL('/options.html#onboarding', worker.url()).href;
  assert.equal(await page.evaluate(() => window.requestedTab), setupUrl);
  assert.equal(context.pages().length, 1);
  await page.goto(setupUrl);

  const guide = page.locator('#onboarding');
  const heading = (name) => guide.getByRole('heading', { name, exact: true }).waitFor();
  const continueStep = () => guide.getByRole('button', { name: 'Continue', exact: true }).click();
  const skip = () => guide.getByRole('button', { name: 'Skip for now' }).click();
  const back = () => page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: 'Setup guide' }).click();
  const review = async (name, href) => {
    await guide.getByRole('link', { name }).click();
    await page.waitForURL(`**${href}`);
  };

  await heading('Connect a provider');
  await skip();
  await heading('Choose voice or chat and set your shortcut');
  await page.reload();
  await heading('Choose voice or chat and set your shortcut');
  await guide.getByRole('button', { name: 'Provider skipped', exact: true }).click();
  await review('Open provider settings', '#providers');
  const providers = page.getByRole('group', { name: 'Chat provider', exact: true });
  await providers.getByLabel('API base URL').fill(baseUrl);
  await providers.getByLabel('Chat model ID').fill('fixture-model');
  assert.equal(await providers.getByLabel('API key').inputValue(), '');
  await providers.getByRole('button', { name: 'Check connection' }).click();
  await providers.getByText('Connected:', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Save providers' }).click();
  await page.getByText('Saved. Close and reopen the assistant', { exact: false }).waitFor();
  assert.deepEqual(requests, [{ path: '/v1/models', authorized: false }]);
  await back();
  await continueStep();

  await heading('Choose voice or chat and set your shortcut');
  await review('Set opening mode and shortcut', '#assistant');
  await page.getByLabel('Opens with').selectOption('chat');
  await page.getByRole('button', { name: 'Hold right Ctrl' }).click();
  await page.keyboard.press('Alt+J');
  await page.getByRole('button', { name: 'Alt + J', exact: true }).waitFor();
  await back();
  await continueStep();

  await heading('Choose where OpenTabs can work');
  await review('Review optional access', '#site-access');
  await page.getByText('The browser asks for access to regular websites', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Allow access across sites' }).click();
  await page.getByText('Access unchanged.', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.requestedPermissions), { origins: ['<all_urls>'], permissions: ['tabs'] });
  assert.equal(context.pages().length, 1);
  await back();
  await skip();

  await heading('Bring preferences from another assistant');
  await review('Open preference import', '#import-preferences');
  const imports = page.locator('#import-preferences');
  await imports.getByRole('button', { name: 'Import from ChatGPT' }).waitFor();
  await imports.getByRole('button', { name: 'Import from Claude' }).waitFor();
  await imports.getByText('See the prompt or paste an answer').click();
  await imports.getByLabel('Pasted answer').fill('- Prefers metric units');
  await imports.getByRole('button', { name: 'Review pasted list' }).click();
  await imports.getByLabel('Use these in every chat.').uncheck();
  await imports.getByRole('button', { name: 'Save preferences' }).click();
  await imports.getByText('Saved 1 preference.', { exact: true }).waitFor();
  await back();
  await continueStep();

  await heading('Try a sample task');
  await guide.getByRole('button', { name: 'Fill sample form' }).click();
  assert.equal(await guide.getByLabel('Full name').inputValue(), 'Alex Example');
  assert.equal(await guide.getByLabel('Email address').inputValue(), 'alex@example.test');
  await guide.getByText('Both practice fields were filled and checked.').waitFor();
  assert.equal(await guide.locator('form').count(), 0);
  await continueStep();

  await heading('Review privacy, learning and personality');
  await review('Open memory settings', '#memory');
  await page.locator('#memory').getByRole('heading', { name: 'Memories' }).waitFor();
  await page.locator('#memory').getByText('Prefers metric units', { exact: true }).waitFor();
  await back();
  await continueStep();

  await heading('Choose how to keep documents');
  await review('Open Documents', '#documents');
  await page.locator('#documents').getByRole('heading', { name: 'Documents' }).waitFor();
  await back();
  await continueStep();
  await heading('You reached the end of setup');
  assert.equal(context.pages().length, 1);
  assert.equal(requests.length, 1);
  await context.close();

  context = await launch();
  const reopened = context.pages()[0];
  await reopened.goto(setupUrl);
  const reopenedGuide = reopened.locator('#onboarding');
  await reopenedGuide.getByRole('heading', { name: 'You reached the end of setup' }).waitFor();
  await reopenedGuide.getByRole('button', { name: 'Site access skipped', exact: true }).click();
  await reopenedGuide.getByRole('heading', { name: 'Choose where OpenTabs can work' }).waitFor();
  assert.deepEqual(await reopened.evaluate(() => chrome.storage.local.get('startWith')), { startWith: 'chat' });
  await reopened.getByRole('button', { name: 'Alt + J', exact: true }).waitFor();
  console.log('Chromium setup guide passed, including page reload and full browser restart.');
} finally {
  await context?.close();
  server.close();
  await rm(root, { recursive: true, force: true });
}
