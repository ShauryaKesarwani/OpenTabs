// npm run build, then run with Playwright on NODE_PATH.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const temporary = await mkdtemp(join(tmpdir(), 'opentabs-document-backup-'));
const extension = resolve('.output/chrome-mv3');
const archive = join(temporary, 'library.opentabs');
const name = 'backup-fixture.txt';
const contents = 'Full name: Synthetic Person\nProject: Observatory';
let context;

async function options(profile) {
  context = await chromium.launchPersistentContext(join(temporary, profile), {
    channel: 'chromium', headless: true, executablePath: process.env.CHROMIUM_BIN,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const page = await context.newPage();
  const id = new URL(worker.url()).hostname;
  await page.goto(`chrome-extension://${id}/options.html#documents`);
  return { page, library: page.getByRole('region', { name: 'Documents', exact: true }) };
}

try {
  const source = await options('source');
  const credential = 'synthetic-source-key';
  await source.page.evaluate(apiKey => chrome.storage.local.set({ openAiCompatibleProvider: { apiKey } }), credential);
  await source.library.locator('input[type=file][multiple]').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(contents),
  });
  await source.library.getByLabel('A copy in this browser').check();
  await source.library.getByLabel('Extract and keep text for search').check();
  await source.library.getByLabel(/This is my resume/).check();
  await source.library.getByRole('button', { name: 'Save document' }).click();
  await source.library.getByLabel(/Share resume summary/).click();
  await source.library.getByText('Sharing enabled.').waitFor();
  await source.library.getByText(/Saved originals [1-9]/).waitFor();
  const downloadEvent = source.page.waitForEvent('download');
  await source.library.getByRole('button', { name: 'Download library backup' }).click();
  const downloaded = await downloadEvent;
  assert.match(downloaded.suggestedFilename(), /^opentabs-documents-.*\.opentabs$/);
  await downloaded.saveAs(archive);
  const bytes = await readFile(archive);
  assert.ok(bytes.includes(contents));
  assert.ok(!bytes.includes(credential) && !bytes.includes('"USERINFO"') && !bytes.includes('"share"'));
  await context.close();

  const target = await options('target');
  const destinationKey = 'synthetic-destination-key';
  await target.page.evaluate(apiKey => chrome.storage.local.set({ openAiCompatibleProvider: { apiKey } }), destinationKey);
  await target.library.getByText('No documents saved yet.').waitFor();
  await target.library.getByText(/Browser estimate for this extension|This browser did not report a storage quota/).waitFor();
  const picker = target.library.getByLabel('Document backup file');
  const restore = target.library.getByRole('button', { name: 'Restore documents' });
  await picker.setInputFiles({ name: 'invalid.opentabs', mimeType: 'application/octet-stream', buffer: Buffer.from('invalid') });
  await target.library.getByText('Choose an OpenTabs document backup.').waitFor();
  assert.equal(await restore.count(), 0);
  await picker.setInputFiles(archive);
  await target.library.getByText('Saved copies 1 · Text-only documents 0 · References 0').waitFor();
  await target.library.getByRole('button', { name: 'Cancel restore' }).click();
  await target.library.getByText('No documents saved yet.').waitFor();
  await picker.setInputFiles(archive);
  await restore.click();
  await target.library.getByText('Restored 1. Skipped 0 identical entries.').waitFor();
  assert.equal(await target.library.getByLabel('Share relevant text with the chat provider').isChecked(), false);
  assert.equal(await target.library.getByLabel(/Share resume summary/).count(), 0);
  await target.library.getByRole('button', { name: 'View saved text' }).click();
  assert.equal(await target.library.getByLabel('Saved text').inputValue(), contents.replace('\n', ' '));
  await picker.setInputFiles(archive);
  await restore.click();
  await target.library.getByText('Restored 0. Skipped 1 identical entries.').waitFor();
  assert.equal(await target.library.getByText(name, { exact: true }).count(), 1);
  const clear = target.library.getByRole('button', { name: 'Clear library' });
  target.page.once('dialog', dialog => dialog.dismiss());
  await clear.click();
  assert.equal(await target.library.getByText(name, { exact: true }).count(), 1);
  target.page.once('dialog', dialog => dialog.accept());
  await clear.click();
  await target.library.getByText('No documents saved yet.').waitFor();
  await target.library.getByText('Saved originals 0 B · Saved text 0 B').waitFor();
  assert.equal(await target.page.evaluate(async () =>
    (await chrome.storage.local.get('openAiCompatibleProvider')).openAiCompatibleProvider.apiKey
  ), destinationKey);
  console.log(`Settings backup download and fresh-profile recovery passed on Chromium ${context.browser()?.version() ?? 'extension'}.`);
} finally {
  await context?.close();
  await rm(temporary, { recursive: true, force: true });
}
