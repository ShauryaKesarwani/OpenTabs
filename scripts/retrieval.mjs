// NODE_PATH pointing at Playwright, as for tests/documents.chromium.mjs
import { createRequire } from 'node:module';
import os from 'node:os';
import { build } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const bundle = await build({ configFile: false, logLevel: 'error', build: {
  write: false, lib: { entry: 'src/documents/index.ts', name: 'library', formats: ['iife'] },
} });
const browser = await chromium.launch({ channel: 'chromium' });
try {
  console.log(browser.version(), process.version, os.platform(), os.arch(), os.cpus()[0].model);
  const page = await browser.newPage();
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  await page.goto('http://localhost/');
  await page.addScriptTag({ content: bundle[0].output[0].code });
  console.table(await page.evaluate(async () => {
    const { saveDocument, setDocumentSharing, documentExcerpts, listDocuments } = window.library;
    const topics = ['aviation', 'botany', 'robotics', 'logistics', 'astronomy', 'ceramics'];
    const sources = new Map();
    const results = [];
    for (const size of [12, 100, 500]) {
      const start = performance.now();
      for (let i = sources.size; i < size; i++) {
        const topic = topics[i % topics.length];
        const name = 'source-' + i + '.txt';
        const text = i < 6 ? 'Resume Candidate' + i + ' University degree in ' + topic + ' employment internship at Lab' + i :
          'Newsletter ' + i + ' University ' + topic + ' internship opportunities. ' + 'Career advice for new graduates. '.repeat(25);
        sources.set(name, text.trim().slice(0, text.length > 600 ? text.lastIndexOf(' ', 600) : text.length));
        await saveDocument(new File([text], name), { mode: 'text', text });
      }
      for (const doc of await listDocuments()) if (!doc.share) await setDocumentSharing(doc.id, true);
      const indexMs = performance.now() - start;
      const times = [];
      let hits = 0, correct = 0, total = 0;
      for (let i = 0; i < 60; i++) {
        const id = i % 6;
        const query = (i % 12 < 6 ? 'degree in ' : 'Candidate' + id + ' internship ') + topics[id];
        const before = performance.now();
        const rows = await documentExcerpts(query);
        times.push(performance.now() - before);
        if (rows.some(row => row.startsWith('[source-' + id + '.txt,'))) hits++;
        for (const row of rows) {
          total++;
          const match = /^\[(.+), chunk (\d+)\] (.+)$/.exec(row);
          if (match && match[2] === '1' && sources.get(match[1]) === match[3]) correct++;
        }
      }
      times.sort((a,b) => a-b);
      results.push({ size, indexMs, hits, correct, total, p50: times[29], p95: times[56] });
    }
    return results;
  }));
} finally { await browser.close(); }
