import test from 'node:test';
import assert from 'node:assert/strict';
import { matches, resumedContext } from '../src/agent/continuation.ts';
import { nextDecision } from '../src/agent/loop.ts';

const scope = { tabId: 4, windowId: 2, url: 'https://example.test/path?q=1#view' };
const provider = { baseUrl: 'https://provider.test/v1', model: 'mock' };
const item = { ...scope, ...provider, expires: 100, goal: 'Fill the field',
  messages: [{ role: 'user', content: 'Use Oslo' }, { role: 'assistant', content: 'OK' },
    { role: 'user', content: 'Fill the field' }],
  previousTools: ['type'], action: { tool: 'switch_tab', tabId: 4 }, id: 'a' };

test('a continuation is scoped to one exact tab, URL, provider and time window', () => {
  assert.ok(matches(item, scope, provider, 99));
  assert.ok(!matches(item, scope, provider, 100));
  for (const change of [{ tabId: 3 }, { windowId: 5 }, { url: scope.url + '2' },
    { url: 'https://example.test/path?q=2#view' }, { model: 'other' }, { baseUrl: 'https://other.test' }]) {
    assert.ok(!matches({ ...item, ...change }, scope, provider, 99));
  }
});

test('arrival is a completed tool result, not a pending action; budget spans pages', async () => {
  const context = resumedContext({ ...item, previousTools: Array(11).fill('read') });
  assert.deepEqual(context.messages, item.messages);
  assert.equal(context.observation, undefined);
  assert.equal(context.steps[0].result.arrived, true);
  const decision = await nextDecision(context, async () => ({ action: item.action, id: 'b' }),
    new AbortController().signal);
  assert.match(decision.text, /tool limit/);
});

test('an immediate retry of the approved destination is suppressed', async () => {
  for (const action of [item.action, { tool: 'navigate', url: scope.url, newTab: true }]) {
    const context = resumedContext({ ...item, action });
    const decision = await nextDecision(context, async () => ({ action, id: 'retry' }),
      new AbortController().signal);
    assert.match(decision.text, /avoid repeating/);
  }
});
