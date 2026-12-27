// Run with Playwright on NODE_PATH: node tests/documents.chromium.mjs
import { createRequire } from 'node:module';
import { build } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const bundle = await build({
  configFile: false, logLevel: 'error',
  build: {
    write: false, minify: false,
    lib: { entry: 'src/documents/index.ts', name: 'library', formats: ['iife'] },
  },
});
const browser = await chromium.launch({ channel: 'chromium', executablePath: process.env.CHROMIUM_BIN });
try {
  const page = await browser.newPage();
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  await page.goto('http://localhost/');
  await page.addScriptTag({ content: bundle[0].output[0].code });
  await page.evaluate(async () => {
    const { saveDocument, listDocuments, getDocumentFile, deleteDocument,
      setDocumentSharing, documentExcerpts, verifyReselection } = window.library;
    function check(condition, message) {
      if (!condition) throw new Error(message);
    }
    async function rejects(promise, pattern) {
      try { await promise; } catch (error) {
        if (pattern.test(error.message)) return;
        throw error;
      }
      throw new Error(`Expected rejection: ${pattern}`);
    }

    const file = new File(['original'], 'resume.txt', { type: 'text/plain' });
    const text = 'project '.repeat(240) + 'project aviation';
    await saveDocument(file, { mode: 'copy', text });
    const [copy] = await listDocuments();
    check(!copy.share && copy.hasText && !copy.linked, 'Unexpected metadata');
    check(await (await getDocumentFile(copy.id)).text() === 'original', 'Copy lost');
    check(!(await documentExcerpts('aviation')).length, 'Private content leaked');
    await setDocumentSharing(copy.id, true);
    const hits = await documentExcerpts('aviation project');
    check(hits.length === 3 && hits.every(hit => hit.length < 750), 'Unbounded excerpts');
    check(hits[0].includes(file.name) && hits[0].includes('aviation'), 'Missing source or wrong ranking');
    check(!(await documentExcerpts('unrelated')).length, 'Irrelevant match');
    await setDocumentSharing(copy.id, false);
    check(!(await documentExcerpts('aviation')).length, 'Revoked content leaked');

    await rejects(saveDocument(file, { mode: 'text', text: 'local ' + ' '.repeat(200_000) + 'beyond' }), /200,000/);
    await saveDocument(file, { mode: 'text', text: 'local' });
    const extracted = (await listDocuments()).find(item => item.mode === 'text');
    await rejects(getDocumentFile(extracted.id), /text/);
    await setDocumentSharing(extracted.id, true);
    check((await documentExcerpts('local')).length === 1, 'Text missing');
    check(!(await documentExcerpts('beyond')).length, 'Text limit exceeded');
    await rejects(saveDocument(new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'large'),
      { mode: 'copy', text: '' }), /20 MiB/);

    await saveDocument(file, { mode: 'reference', text, location: 'mapped' });
    const ref = (await listDocuments()).find(item => item.location === 'mapped');
    check(!ref.linked && !ref.hasText, 'Reference retained content');
    await rejects(getDocumentFile(ref.id), /Reselect/);
    await verifyReselection(ref.id, file);
    await rejects(verifyReselection(ref.id, new File(['modified'], file.name)), /changed/);

    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(file.name, { create: true });
    async function replace(contents) {
      const writer = await handle.createWritable();
      await writer.write(contents);
      await writer.close();
    }
    await replace(file);
    await saveDocument(file, { mode: 'reference', handle, text });
    const linked = (await listDocuments()).find(item => item.linked);
    check(await (await getDocumentFile(linked.id)).text() === 'original', 'Handle lost');
    await replace('modified');
    await rejects(getDocumentFile(linked.id), /changed/);
    await root.removeEntry(file.name);
    await rejects(getDocumentFile(linked.id), /Reselect/);
    await Promise.all((await listDocuments()).map(item => deleteDocument(item.id)));
    await rejects(setDocumentSharing(copy.id, true), /not found/);
    check(!(await listDocuments()).length, 'Deleted record resurrected');
    const db = await new Promise(resolve => {
      indexedDB.open('opentabs-documents').onsuccess = event => resolve(event.target.result);
    });
    for (const store of db.objectStoreNames) {
      const count = await new Promise(resolve => {
        db.transaction(store).objectStore(store).count().onsuccess = event => resolve(event.target.result);
      });
      check(count === 0, `Orphans in ${store}`);
    }
    db.close();
  });
} finally {
  await browser.close();
}
