import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeDecision, DecisionError } from '../src/providers/decision.ts';
import { travelStep } from '../src/agent/travel.ts';

test('tool variants decode, extra calls queue in order and stop at the first invalid one', () => {
  const decode = message => decodeDecision({ choices: [{ message }] });
  const call = (name, args) => ({ function: { name, arguments: args } });
  const first = call('read', { mode: 'interactive' });
  const good = call('click', '{"id":"a"}');
  const batch = decode({ content: null, tool_calls: [first, good, call('click', '{}'), good] });
  assert.deepEqual(batch.action, { tool: 'read', mode: 'interactive' });
  assert.deepEqual(batch.rest.map(item => item.action), [{ tool: 'click', id: 'a' }]);
  assert.equal(decode({ tool_calls: Array(20).fill(good) }).rest.length, 7);
  assert.equal(decode({ content: [{ type: 'text', text: 'OK' }] }).text, 'OK');
  assert.throws(() => decode({ content: null, tool_calls: [call('click', '{}'), good] }), { reason: 'invalid-tool-arguments' });
  assert.throws(() => decode({ content: '' }), DecisionError);
});

test('flight steps preserve direction, city and next January without guessing ambiguous options', () => {
  const goal = 'Open Skyscanner and find flights from Mumbai to Kolkata on 1 January.';
  const now = new Date(2026, 11, 28);
  const step = (elements, steps = []) => travelStep({ steps, observation: { currentPage: { elements } } }, goal, now)?.action;
  const typed = text => ({ id: 's', action: { tool: 'type', text }, result: { verified: true } });
  const from = { id: 'f', role: 'textbox', label: 'Where from?' };
  const to = { id: 't', role: 'textbox', label: 'Where to?' };
  assert.deepEqual(step([to, from]), { tool: 'type', id: 'f', text: 'Mumbai' });
  assert.deepEqual(step([to, { ...from, value: 'Mumbai' }]), { tool: 'type', id: 't', text: 'Kolkata' });
  const option = (id, label) => ({ id, role: 'button', label, option: true });
  assert.deepEqual(step([option('x', 'Muli (MUM)'), option('y', 'Mumbai (BOM)')], [typed('Mumbai')]), { tool: 'click', id: 'y' });
  assert.equal(step([option('x', 'Mumbai (BOM)'), option('y', 'Mumbai All Airports')], [typed('Mumbai')]), undefined);
  const days = ['Thursday, 1 January 2026', 'Friday, 1 January 2027'].map((label, i) => ({ id: `d${i}`, role: 'button', label }));
  assert.deepEqual(step(days, [typed('Mumbai'), typed('Kolkata')]), { tool: 'click', id: 'd1' });
});
