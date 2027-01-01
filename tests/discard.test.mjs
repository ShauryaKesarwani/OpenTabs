import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAction } from '../src/agent/tools.ts';
import { reviewDiscard, discardApproved } from '../src/browser/discard.ts';

function fixture() {
  const tab = { id: 2, windowId: 5, title: 'Travel notes', url: 'https://read.test/path?secret', incognito: false,
    discarded: false, audible: false, active: false, highlighted: false, pinned: false, status: 'complete' };
  const scope = { tabId: 1, windowId: 5, documentKey: 'task-page' };
  const abort = new AbortController();
  const open = [tab];
  const writes = [];
  const check = { frameId: 0, documentId: 'doc', result: { key: 'fallback' } };
  const api = {
    permissions: { contains: async grant => {
      assert.deepEqual(grant.permissions, ['tabs']);
      if (grant.origins) assert.deepEqual(grant.origins, ['https://read.test/*']);
      return true;
    } },
    tabs: {
      query: async request => { assert.deepEqual(request, { windowId: 5 }); return open; },
      get: async id => { assert.equal(id, tab.id); return tab; },
      discard: async id => { writes.push(id); tab.discarded = true; return tab; },
    },
    scripting: { executeScript: async ({ target, args }) => {
      assert.deepEqual(target, { tabId: tab.id });
      assert.deepEqual(args, [tab.url]);
      return [check];
    } },
  };
  const review = () => reviewDiscard(api, scope, 'Travel', abort.signal);
  const execute = (prompt, answer = 'Unload once') => discardApproved(api, scope, 'Travel', abort.signal, prompt, answer);
  return { tab, open, writes, scope, api, check, review, execute, abort };
}

test('discard requires a nonempty query and rejects caller-supplied approval, IDs or a bulk operation', () => {
  assert.deepEqual(parseAction('discard_tab', '{"query":" Travel "}'), { tool: 'discard_tab', query: 'Travel' });
  for (const input of [{}, { query: 2 }, { query: ' ' }, { query: 'a'.repeat(101) }, { query: 'a', tabId: 2 },
    { query: 'a', automatic: true }, { query: 'a', all: true }]) {
    assert.throws(() => parseAction('discard_tab', JSON.stringify(input)));
  }
});

test('one-time explicit approval targets one tab and verifies both Chromium and Firefox outcomes', async () => {
  for (const firefox of [true, false]) {
    const f = fixture();
    if (firefox) {
      delete f.check.documentId;
      f.api.tabs.discard = async id => { f.writes.push(id); f.tab.discarded = true; };
    }
    const prompt = await f.review();
    assert.equal(prompt.kind, 'approval');
    assert.equal(prompt.automatic, false);
    assert.equal(prompt.destination, 'https://read.test');
    assert.match(prompt.text, /tab 2 .*read.test.*Travel notes/s);
    assert.doesNotMatch(JSON.stringify(prompt), /secret|fallback/);
    await assert.rejects(f.execute({ ...prompt }), /approval/);
    assert.deepEqual(await f.execute(prompt), { discarded: true });
    await assert.rejects(f.execute(prompt), /approval/);
    assert.deepEqual(f.writes, [2]);
  }
});

test('missing and ambiguous matches, including active duplicates, require clarification', async () => {
  const f = fixture();
  f.open.push({ ...f.tab, id: 1, active: true });
  await assert.rejects(f.review(), /Several tabs.*Which/);
  f.open.splice(0);
  await assert.rejects(f.review(), /No matching.*Which/);
  assert.deepEqual(f.writes, []);
});

test('never unload the task tab, protected tabs or targets with uncertain metadata', async () => {
  for (const change of [{ id: 1 }, { active: true }, { active: undefined }, { highlighted: true }, { pinned: true },
    { windowId: 9 }, { splitViewId: 2 }, { incognito: true }, { url: 'about:config' }, { url: 'https://user@read.test' },
    { status: 'loading' }, { status: 'unloaded' }, { status: undefined }, { pendingUrl: 'https://read.test' },
    { sharingState: { camera: true } }, { audible: true }, { audible: undefined }, { autoDiscardable: false }, { frozen: true }, { discarded: true }, { discarded: undefined }]) {
    const f = fixture();
    Object.assign(f.tab, change);
    await assert.rejects(f.review());
    assert.deepEqual(f.writes, []);
  }
});

test('stale, cancelled or denied approvals and missing access never reach discard', async () => {
  for (const change of [
    f => f.scope.documentKey = 'moved', f => f.tab.url += '#other', f => f.tab.title += ' changed',
    f => f.tab.active = true, f => f.tab.audible = true, f => f.tab.id = 3,
    f => f.open.push({ ...f.tab, id: 9 }), f => f.check.documentId = 'reload',
    f => f.check.frameId = 1, f => f.check.result = 'work', f => f.check.result = 'media',
    f => f.check.result = 'unknown', f => f.api.scripting.executeScript = async () => [],
    f => f.api.permissions.contains = async () => false, f => f.api.permissions.contains = async grant => !grant.origins,
    f => f.api.scripting.executeScript = async () => { f.tab.active = true; return [f.check]; },
    f => f.abort.abort(),
  ]) {
    const f = fixture();
    const prompt = await f.review();
    change(f);
    await assert.rejects(f.execute(prompt));
    assert.deepEqual(f.writes, []);
  }
  const f = fixture();
  delete f.check.documentId;
  const prompt = await f.review();
  f.check.result = { key: 'same-url-reload' };
  await assert.rejects(f.execute(prompt), /changed/);
  await assert.rejects(f.execute(await f.review(), 'Decline'), /approval/);
  assert.deepEqual(f.writes, []);
});

test('unsupported API, rejected write and fulfilled no-op explain failure without retry or substitution', async () => {
  const missing = fixture();
  delete missing.api.tabs.discard;
  await assert.rejects(missing.review(), /does not support/);
  for (const rejected of [false, true]) {
    const f = fixture();
    f.api.tabs.discard = async id => { f.writes.push(id); if (rejected) throw Error('private'); };
    await assert.rejects(f.execute(await f.review()), /Could not confirm/);
    assert.deepEqual(f.writes, [2]);
  }
});
