import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAction } from '../src/agent/tools.ts';
import { maxSteps, nextDecision, repeats } from '../src/agent/loop.ts';

const click = { id: 'step', action: { tool: 'click', id: 'field' } };
const decide = async () => click;

test('page and tab lookups are bounded and accept only known modes', () => {
  assert.throws(() => parseAction('read', '{"level":"html"}'));
  assert.equal(parseAction('read', '{"level":"layout"}').level, 'layout');
  assert.throws(() => parseAction('tabs', '{"offset":-1}'));
  assert.throws(() => parseAction('press', '{"id":"1.2","key":"Ctrl+Enter"}'));
  assert.throws(() => parseAction('press', '{"id":"1.2","key":"Enter","ctrlKey":true}'));
});

test('mock provider cannot enable tools, exceed the task limit or act after Stop', async () => {
  const abort = new AbortController();
  const context = { steps: [], browserMode: false };
  assert.ok('text' in await nextDecision(context, decide, abort.signal));
  context.browserMode = true;
  assert.deepEqual((await nextDecision(context, decide, abort.signal)).action, click.action);
  context.steps = Array(maxSteps - 1).fill(click);
  assert.ok('action' in await nextDecision(context, decide, abort.signal));
  context.steps = Array(maxSteps).fill(click);
  assert.match((await nextDecision(context, decide, abort.signal)).text, new RegExp(`Stopped after ${maxSteps} steps`));
  // The last call may still summarize what was found.
  assert.equal((await nextDecision(context, async c => ({ text: `finish ${c.finish}` }), abort.signal)).text, 'finish true');
  context.steps = [];
  context.finish = false;
  await assert.rejects(nextDecision(context, async () => {
    abort.abort();
    return click;
  }, abort.signal), { name: 'AbortError' });
});

test('repeats are counted by label, so a new element ID does not hide a loop', () => {
  const step = id => ({ id, action: { tool: 'click', id }, label: 'Load more', result: {} });
  const context = { steps: [step('a1'), step('b2')] };
  assert.equal(repeats(context, step('c3')), 2);
  assert.equal(repeats(context, { ...step('c3'), label: 'Next' }), 0);
});

test('untrusted tool calls cannot inject approval, use internal tools or navigate unsafe URLs', () => {
  for (const [name, args] of [
    ['describe', { id: 'field' }], ['describe-point', { x: 1, y: 1 }], ['settle', {}], ['search', { id: 'field' }], ['click_at', { x: 1001, y: 0 }],
    ['navigate', { url: 'javascript:alert(1)', newTab: false }],
    ['navigate', { url: 'https://user:pass@example.test/', newTab: true }],
  ]) assert.throws(() => parseAction(name, JSON.stringify(args)));
  // Extra keys never travel further, whatever they claim.
  assert.deepEqual(parseAction('click', '{"id":"field","approved":true,"tool":"type"}'), { tool: 'click', id: 'field' });
  assert.deepEqual(parseAction('attach', '{"label":"Résumé","file":"resume.pdf"}'), { tool: 'attach', label: 'Résumé' });
  assert.deepEqual(parseAction('scroll', '{"direction":"down"}'), { tool: 'scroll', direction: 'down' });
});
