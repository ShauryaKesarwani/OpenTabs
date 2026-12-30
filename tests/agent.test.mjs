import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAction } from '../src/agent/tools.ts';
import { maxSteps, nextDecision, repeats } from '../src/agent/loop.ts';

const click = { id: 'step', action: { tool: 'click', id: 'field' } };
const decide = async () => click;

test('page and tab lookups are bounded and accept only known modes', () => {
  assert.throws(() => parseAction('read', '{"mode":"html"}'));
  assert.equal(parseAction('read', '{"mode":"forms"}').mode, 'forms');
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
  assert.match((await nextDecision(context, decide, abort.signal)).text, /Stopped after 60 steps/);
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
    ['attach', { label: 'Résumé', file: 'resume.pdf' }], ['attach', { label: 'Résumé', approved: true }],
    ['click', { id: 'field', approved: true }], ['describe', { id: 'field' }],
    ['read', { tool: 'type' }], ['settle', {}], ['search', { id: 'field' }], ['wait', { ms: 60000 }],
    ['navigate', { url: 'javascript:alert(1)', newTab: false }],
    ['navigate', { url: 'https://user:pass@example.test/', newTab: true }],
  ]) assert.throws(() => parseAction(name, JSON.stringify(args)));
  assert.deepEqual(parseAction('scroll', '{"direction":"down"}'), { tool: 'scroll', direction: 'down' });
});
