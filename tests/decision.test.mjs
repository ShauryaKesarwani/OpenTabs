import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAction } from '../src/agent/tools.ts';
import { decodeDecision, DecisionError } from '../src/providers/decision.ts';

test('tool variants decode, extra calls queue in order and stop at the first invalid one', () => {
  const decode = message => decodeDecision({ choices: [{ message }] });
  const call = (name, args) => ({ function: { name, arguments: args } });
  const first = call('read', { level: 'layout' });
  const good = call('click', '{"id":"a"}');
  const batch = decode({ content: null, tool_calls: [first, good, call('click', '{}'), good] });
  assert.deepEqual(batch.action, { tool: 'read', level: 'layout' });
  assert.deepEqual(batch.rest.map(item => item.action), [{ tool: 'click', id: 'a' }]);
  assert.equal(decode({ tool_calls: Array(20).fill(good) }).rest.length, 7);
  assert.equal(decode({ content: [{ type: 'text', text: 'OK' }] }).text, 'OK');
  assert.throws(() => decode({ content: null, tool_calls: [call('click', '{}'), good] }), { reason: 'invalid-tool-arguments' });
  assert.throws(() => decode({ content: '' }), DecisionError);
});

test('slightly wrong calls are repaired, and the rest explain themselves', () => {
  const action = (name, args) => parseAction(name, typeof args === 'string' ? args : JSON.stringify(args));
  assert.deepEqual(action('functions.click', { element: 12, reason: 'because' }), { tool: 'click', id: '12' });
  assert.deepEqual(action('read', '"{\\"mode\\":\\"full\\",\\"offset\\":\\"40\\",\\"query\\":null}"'), { tool: 'read', level: 'text', offset: 40 });
  assert.deepEqual(action('goto', { url: 'www.example.com/a' }), { tool: 'navigate', url: 'https://www.example.com/a' });
  assert.deepEqual(action('press', { id: 'a', key: 'esc' }), { tool: 'press', id: 'a', keys: ['Escape'] });
  assert.deepEqual(action('click_at', { coordinate: [500, '20'] }), { tool: 'click_at', x: 500, y: 20 });
  assert.deepEqual(action('screenshot', ''), { tool: 'screenshot' });
  assert.deepEqual(action('wait', { ms: 60000 }), { tool: 'wait', ms: 10000 });
  assert.throws(() => action('click', {}), /click: id/);
  assert.throws(() => action('hover', {}), /there is no tool "hover"\. Tools: read/);
  assert.throws(() => action('click', '{"id":'), /not valid JSON/);
});

test('calls a local server left in the text are decoded, and thinking is dropped', () => {
  const decode = content => decodeDecision({ choices: [{ message: { content } }] });
  const json = decode('<think>hm</think><tool_call>\n{"name":"click","arguments":{"id":"a1"}}\n</tool_call><tool_call>{"name":"scroll","arguments":{"direction":"down"}}</tool_call>');
  assert.deepEqual([json.action, json.rest[0].action], [{ tool: 'click', id: 'a1' }, { tool: 'scroll', direction: 'down' }]);
  assert.deepEqual(decode('<tool_call><function=type><parameter=id>b2</parameter><parameter=text>Oslo</parameter></function></tool_call>').action,
    { tool: 'type', id: 'b2', text: 'Oslo' });
  assert.equal(decode('<think>secret plan</think>Done.').text, 'Done.');
  assert.throws(() => decode('<tool_call>click it</tool_call>'), { reason: 'invalid-call' });
});
