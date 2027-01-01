import assert from 'node:assert/strict';
import test from 'node:test';
import { tabPage } from '../src/browser/tab-list.ts';

const tab = id => ({ id, title: `Flight ${id}`, url: `https://example.test/${id}?secret`,
  active: false, lastAccessed: id, incognito: false, discarded: false, status: 'complete' });
const lookup = (open, action = {}, current = 99) => tabPage(open, { tool: 'tabs', ...action }, current);

test('the task page uses one slot even if inactive, missing from the query, duplicated or very old', () => {
  const open = Array.from({ length: 37 }, (_, i) => tab(i + 1));
  for (const current of [1, 36, 99]) {
    const result = lookup([...open, tab(36), tab(37)], {}, current);
    assert.deepEqual(result.tabs.map(item => item.tabId),
      open.toReversed().filter(t => t.id !== current).slice(0, 9).map(t => t.id));
    assert.equal(result.nextOffset, 9);
    assert.equal(result.tabs[0].origin, 'https://example.test');
    assert.doesNotMatch(JSON.stringify(result), /secret/);
    const next = lookup(open, { offset: result.nextOffset }, current);
    assert.equal(next.tabs.length, 9);
    assert.equal(next.tabs.some(item => result.tabs.some(t => t.tabId === item.tabId)), false);
  }
  assert.deepEqual(lookup([tab(1)], {}, 1).tabs, []);
  assert.equal(lookup(open, { query: 'FLIGHT 2' }).total, 11);
  assert.equal(lookup(open, { offset: 36 }).nextOffset, null);
});

test('positive finite lastAccessed wins, ties and missing or unusual times preserve query order', () => {
  const open = [undefined, 300, NaN, 150.5, Infinity, 300, -1, 0].map((lastAccessed, i) => ({ ...tab(i + 1), lastAccessed }));
  assert.deepEqual(lookup(open).tabs.map(item => item.tabId), [2, 6, 4, 1, 3, 5, 7, 8]);
});

test('default context excludes unloaded, uncertain, private, credentialed, privileged and invalid tabs', () => {
  const open = [{ discarded: true }, { frozen: true }, { status: 'unloaded' }, { status: 'loading' },
    { pendingUrl: 'https://example.test' }, { status: undefined }, { incognito: true }, { id: -1 },
    { url: 'https://user:password@example.test/' }, { url: 'about:config' }, { url: 'https://[' }, { url: undefined },
    { title: undefined }].map((props, i) => ({ ...tab(i + 1), ...props }));
  assert.deepEqual(lookup(open).tabs.map(t => t.tabId), [13]);
  assert.deepEqual(lookup(open, { includeUnloaded: true }).tabs.filter(t => t.unloaded).map(t => t.tabId), [3, 2, 1]);
});
