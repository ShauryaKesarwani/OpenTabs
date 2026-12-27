import assert from 'node:assert/strict';
import test from 'node:test';
import { tabPage } from '../src/browser/tab-list.ts';

test('tab lookup searches beyond the first page, filtering private and suspended tabs', () => {
  const open = Array.from({ length: 37 }, (_, i) => ({
    id: i + 1, title: `Flight ${i}`, url: `https://example.test/${i}?secret`,
    active: false, lastAccessed: i, incognito: i === 36, frozen: i === 35, discarded: i === 34,
  }));
  const first = tabPage(open, { tool: 'tabs' });
  assert.equal(first.total, 34);
  assert.equal(first.tabs[0].tabId, 34);
  assert.equal(first.tabs[0].origin, 'https://example.test');
  const last = tabPage(open, { tool: 'tabs', offset: first.nextOffset });
  assert.equal(last.tabs.length, 14);
  assert.equal(last.nextOffset, null);
  assert.equal(tabPage(open, { tool: 'tabs', query: 'flight 0' }).tabs[0].tabId, 1);
  assert.equal(tabPage(open, { tool: 'tabs', includeUnloaded: true }).total, 36);
});
