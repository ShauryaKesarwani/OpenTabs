import assert from 'node:assert/strict';
import test from 'node:test';
import { screenshotRequest } from '../src/agent/routine.ts';
import { contextUsage } from '../src/providers/usage.ts';

test('only a literal current-page screenshot request starts local preview', () => {
  for (const goal of ['Screenshot', 'Please take a PNG screenshot of this tab.', 'Capture a screen shot of the visible page!']) {
    assert.equal(screenshotRequest(goal), true);
  }
  for (const goal of ['Do not take a screenshot', 'Explain “screenshot”', 'Screenshot the desktop', 'Screenshot and send it to a site']) {
    assert.equal(screenshotRequest(goal), false);
  }
});

test('estimate one image allowance only when usage was not reported', () => {
  assert.deepEqual(contextUsage({}, 'text', 'done', true), { used: 4098, estimated: true });
  assert.deepEqual(contextUsage({ total_tokens: 100 }, 'text', 'done', true), { used: 100, estimated: false });
});
