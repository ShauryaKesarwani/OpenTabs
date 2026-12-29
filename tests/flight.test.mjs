import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeDecision, DecisionError } from '../src/providers/decision.ts';
import { requestedTravelControl, travelStep } from '../src/agent/travel.ts';

test('HTTP 200 tool variants accept only the first validated action', () => {
  const decode = message => decodeDecision({ choices: [{ message }] });
  const first = { function: { name: 'read', arguments: { mode: 'interactive' } } };
  assert.deepEqual(decode({ content: null, tool_calls: [first, { function: { name: 'click' } }] }).action,
    { tool: 'read', mode: 'interactive' });
  assert.equal(decode({ content: [{ type: 'text', text: 'OK' }] }).text, 'OK');
  assert.throws(() => decode({ content: null, tool_calls: [{ function: { name: 'click', arguments: '{}' } }] }),
    { reason: 'invalid-tool-arguments' });
  assert.throws(() => decode({ content: '' }), DecisionError);
});

test('flight controls preserve direction, city and next January without guessing ambiguous options', () => {
  const goal = 'Open Skyscanner and find flights from Mumbai to Kolkata on 1 January.';
  const now = new Date(2026, 11, 28);
  const type = (label, text) => requestedTravelControl(goal, { tool: 'type', text }, { label }, now);
  assert.ok(type('From', 'Mumbai'));
  assert.ok(!type('To', 'Mumbai'));
  const click = (label, option = false) => requestedTravelControl(goal, { tool: 'click' }, { label, option }, now);
  assert.ok(click('Friday, 1 January 2027'));
  assert.ok(!click('1 January 2026'));
  assert.ok(!click('Muli (MUM)', true));
  const steps = [{ action: { tool: 'type', text: 'Mumbai' }, result: { verified: true, combo: true } }];
  const elements = ['Mumbai (BOM)', 'Mumbai All Airports'].map(label => ({ label, option: true }));
  assert.equal(travelStep({ steps, observation: { currentPage: { elements } } }, goal, now), undefined);
});
