// NODE_PATH=/path/to/playwright/node_modules node tests/documents-backup.browser.mjs [chromium|firefox]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { build } from 'vite';

const playwright = createRequire(import.meta.url)('playwright');
const browserName = process.argv[2] ?? 'chromium';
assert.ok(['chromium', 'firefox'].includes(browserName));
const bundle = await build({
  configFile: false, logLevel: 'error',
  build: { write: false, lib: { entry: 'src/documents/index.ts', name: 'library', formats: ['iife'] } },
});
const browser = await playwright[browserName].launch(browserName === 'chromium'
  ? { channel: 'chromium', executablePath: process.env.CHROMIUM_BIN }
  : { executablePath: process.env.FIREFOX_BIN });

const title = 'Résumé.txt';
const original = 'Full name: Synthetic Person\nProject Orion';
const newer = 'Replacement bytes here';
const referenceBytes = 'Reference-only bytes';
const text = 'Résumé evidence café';
const origin = 'http://opentabs-backup.localhost';
const magic = Buffer.from('OPENTABS-DOCUMENTS\n');
const secret = 'synthetic-provider-key-fixture';

function uint32(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
}

function makeArchive(records, version = 1) {
  const entries = records.flatMap(({ metadata, payload }) => {
    const bytes = Buffer.from(JSON.stringify(metadata));
    return [uint32(bytes.length), bytes, payload ?? Buffer.alloc(0)];
  });
  return Buffer.concat([magic, uint32(version), uint32(records.length), ...entries]);
}

function copyRecord(payload) {
  return {
    metadata: {
      name: 'hand-built.txt', mode: 'copy', createdAt: 1, lastModified: 2, type: 'text/plain',
      size: payload.length, digest: createHash('sha256').update(payload).digest('hex'), parts: [],
    },
    payload,
  };
}

async function fixture() {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.route(origin + '/**', route => route.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  await page.goto(origin);
  await page.addScriptTag({ content: bundle[0].output[0].code });
  return { context, page };
}

try {
  const source = await fixture();
  const exported = await source.page.evaluate(async ({ title, original, referenceBytes, text, secret, browserName }) => {
    const { saveDocument, listDocuments, setDocumentSharing, exportDocumentBackup, getDocumentLibraryUsage } = window.library;
    function file(bytes, name) {
      return new File([bytes], name, { type: 'text/plain', lastModified: 1234 });
    }
    localStorage.setItem('provider-key-fixture', secret);
    await saveDocument(file(original, title), { mode: 'copy', text: original, resume: true });
    const [resume] = await listDocuments();
    await setDocumentSharing(resume.id, true);
    await saveDocument(file(original, title), { mode: 'text', text });
    const notes = (await listDocuments()).find(item => item.mode === 'text');
    await setDocumentSharing(notes.id, true);
    let handle;
    if (browserName === 'chromium') {
      const root = await navigator.storage.getDirectory();
      handle = await root.getFileHandle('reference.txt', { create: true });
      const writer = await handle.createWritable();
      await writer.write(referenceBytes);
      await writer.close();
    }
    await saveDocument(file(referenceBytes, 'reference.txt'), { mode: 'reference', handle, location: 'Local folder' });
    const rows = await listDocuments();
    const usage = await getDocumentLibraryUsage();
    const archive = await exportDocumentBackup();
    return { ids: rows.map(row => row.id), handleLinked: rows.some(row => row.linked), usage,
      bytes: Array.from(new Uint8Array(await archive.arrayBuffer())) };
  }, { title, original, referenceBytes, text, secret, browserName });
  assert.equal(exported.handleLinked, browserName === 'chromium');
  assert.equal(exported.usage.copyBytes, Buffer.byteLength(original));
  assert.equal(exported.usage.textBytes, Buffer.byteLength(original) + Buffer.byteLength(text));
  const archive = Buffer.from(exported.bytes);
  for (const privateRecord of ['"USERINFO"', '"share"', '"linked"', '"handle"', '"id"', secret, referenceBytes]) {
    assert.ok(!archive.includes(privateRecord), privateRecord + ' was included in the backup');
  }
  await source.context.close();

  const target = await fixture();
  assert.deepEqual(await target.page.evaluate(() => window.library.listDocuments()), []);
  const result = await target.page.evaluate(async ({ bytes, original, referenceBytes, text, title, newer, secret }) => {
    const library = window.library;
    const file = (data, name) => new File([data], name, { type: 'text/plain' });
    localStorage.setItem('provider-key-fixture', secret);
    const backup = new Blob([new Uint8Array(bytes)]);
    const plan = await library.prepareDocumentRestore(backup);
    if ((await library.listDocuments()).length) throw new Error('Preview wrote to the library');
    // Create an identical entry and a different version while the preview is open.
    await library.saveDocument(file(original, title), { mode: 'copy', text: original, resume: true });
    const [existing] = await library.listDocuments();
    await library.setDocumentSharing(existing.id, true);
    await library.saveDocument(file(newer, title), { mode: 'copy', text: '' });
    const merge = await plan.apply();
    const rows = await library.listDocuments();
    const existingAfter = rows.find(item => item.id === existing.id);
    if (!existingAfter?.share || !existingAfter.USERINFO?.length) throw new Error('Existing trust was overwritten');
    if (rows.filter(item => item.mode === 'copy' && item.name === title).length !== 2) throw new Error('Different version was lost');
    const repeat = await plan.apply();

    await library.clearDocumentLibrary();
    const cleared = await library.listDocuments();
    // Both plans were validated before either transaction. Only one may add rows.
    const [first, second] = await Promise.all([plan.apply(), plan.apply()]);
    const restored = await library.listDocuments();
    if (restored.some(item => item.share || item.linked || Object.hasOwn(item, 'USERINFO'))) {
      throw new Error('Trust was restored from a backup');
    }
    const [copy, notes, reference] = ['copy', 'text', 'reference'].map(mode => restored.find(row => row.mode === mode));
    const originalFile = await library.getDocumentFile(copy.id);
    if (await originalFile.text() !== original || originalFile.lastModified !== 1234 || originalFile.name !== title) {
      throw new Error('Original file metadata or content failed to round trip');
    }
    if (await library.documentText(notes.id) !== text || reference.location !== 'Local folder') {
      throw new Error('Text or reference metadata failed to round trip');
    }
    await library.verifyReselection(reference.id, file(referenceBytes, 'reference.txt'));
    for (const verification of [
      () => library.verifyReselection(reference.id, file(referenceBytes, 'renamed.txt')),
      () => library.verifyReselection(reference.id, file('x'.repeat(referenceBytes.length), 'reference.txt')),
      () => library.getDocumentFile(reference.id),
      () => library.getDocumentFile(notes.id),
    ]) {
      const error = await verification().then(() => undefined, reason => reason.message);
      if (!/changed|Reselect|Only extracted text/.test(error)) throw new Error('Original file identity was not enforced');
    }
    return { counts: plan.counts, merge, repeat, cleared, first, second, restored,
      excerpts: await library.documentExcerpts('evidence Orion'), key: localStorage.getItem('provider-key-fixture') };
  }, { bytes: exported.bytes, original, referenceBytes, text, title, newer, secret });
  assert.deepEqual(result.counts, { copy: 1, text: 1, reference: 1 });
  assert.deepEqual(result.merge, { added: 2, skipped: 1 });
  assert.deepEqual(result.repeat, { added: 0, skipped: 3 });
  assert.deepEqual(result.cleared, []);
  assert.deepEqual([result.first.added, result.second.added].sort(), [0, 3]);
  assert.equal(result.key, secret);
  assert.deepEqual(result.excerpts, []);
  assert.ok(result.restored.every(row => !exported.ids.includes(row.id)));

  const good = copyRecord(Buffer.from('First record'));
  const bad = copyRecord(Buffer.from('Second record'));
  const malformed = [
    [makeArchive([good], 99), /version/],
    [archive.subarray(0, archive.length - 1), /incomplete/],
    [Buffer.concat([archive, Buffer.from('extra')]), /trailing/],
    [makeArchive([good, { ...bad, payload: Buffer.alloc(bad.payload.length) }]), /fingerprint/],
    [makeArchive([good, copyRecord(Buffer.from([0, 1, 2]))]), /UTF-8/],
    [makeArchive([good, { ...bad, metadata: { ...bad.metadata, name: '../unsafe.txt' } }]), /metadata/],
    [makeArchive([good, { metadata: {
      name: 'unsupported.exe', mode: 'reference', size: 1, type: '', digest: 'a'.repeat(64), createdAt: 1,
    } }]), /metadata/],
    ...['share', 'approval', 'apiKey', 'USERINFO'].map(key => [
      makeArchive([good, { ...bad, metadata: { ...bad.metadata, [key]: 'synthetic' } }]), /metadata/,
    ]),
  ];
  for (const [invalid, message] of malformed) {
    const rejected = await target.page.evaluate(async bytes => {
      try {
        await (await window.library.prepareDocumentRestore(new Blob([new Uint8Array(bytes)]))).apply();
      } catch (error) {
        return error.message;
      }
    }, Array.from(invalid));
    assert.match(rejected, message);
    assert.deepEqual(await target.page.evaluate(() => window.library.listDocuments()), result.restored);
  }

  const attempted = makeArchive([good, bad, good]);
  const rollback = await target.page.evaluate(async bytes => {
    const plan = await window.library.prepareDocumentRestore(new Blob([new Uint8Array(bytes)]));
    const add = IDBObjectStore.prototype.add;
    let sourceWrites = 0;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'sources' && ++sourceWrites === 2) {
        throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
      }
      return add.apply(this, args);
    };
    let error;
    try {
      await plan.apply();
    } catch (reason) {
      error = reason.name;
    } finally {
      IDBObjectStore.prototype.add = add;
    }
    return { error, sourceWrites, rows: await window.library.listDocuments(), retry: await plan.apply() };
  }, Array.from(attempted));
  assert.equal(rollback.error, 'QuotaExceededError');
  assert.equal(rollback.sourceWrites, 2);
  assert.deepEqual(rollback.rows, result.restored);
  assert.deepEqual(rollback.retry, { added: 2, skipped: 1 });

  const counts = await target.page.evaluate(async () => {
    const library = window.library;
    const copy = (await library.listDocuments()).find(item => item.hasText);
    await library.setDocumentSharing(copy.id, true);
    await library.clearDocumentLibrary();
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('opentabs-documents');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const counts = await Promise.all(Array.from(db.objectStoreNames, store => new Promise((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    })));
    db.close();
    const empty = await library.prepareDocumentRestore(await library.exportDocumentBackup());
    return { counts, empty: await empty.apply() };
  });
  assert.deepEqual(counts, { counts: [0, 0, 0, 0], empty: { added: 0, skipped: 0 } });
  await target.context.close();
  console.log(`Document library backup round trip passed on ${browserName} ${browser.version()}.`);
} finally {
  await browser.close();
}
