import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAction } from '../src/agent/tools.ts';
import { nextDecision } from '../src/agent/loop.ts';

const click = { id: 'step', action: { tool: 'click', id: 'field' } };
const decide = async () => click;

test('mock provider cannot enable tools, exceed the task limit or act after Stop', async () => {
  const abort = new AbortController();
  const context = { steps: [], browserMode: false };
  assert.ok('text' in await nextDecision(context, decide, abort.signal));
  context.browserMode = true;
  assert.equal(await nextDecision(context, decide, abort.signal), click);
  context.steps = Array(12).fill(click);
  assert.ok('text' in await nextDecision(context, decide, abort.signal));
  await assert.rejects(nextDecision(context, async () => {
    abort.abort();
    return click;
  }, abort.signal), { name: 'AbortError' });
});

test('untrusted tool calls cannot inject approval, use internal tools or navigate unsafe URLs', () => {
  for (const [name, args] of [
    ['click', { id: 'field', approved: true }], ['describe', { id: 'field' }],
    ['read', { tool: 'type' }], ['wait', { ms: 60000 }],
    ['navigate', { url: 'javascript:alert(1)', newTab: false }],
    ['navigate', { url: 'https://user:pass@example.test/', newTab: true }],
  ]) assert.throws(() => parseAction(name, JSON.stringify(args)));
  assert.deepEqual(parseAction('scroll', '{"direction":"down"}'), { tool: 'scroll', direction: 'down' });
});
