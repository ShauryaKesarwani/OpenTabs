import assert from 'node:assert/strict';
import test from 'node:test';
import { finishOnboardingStep, onboardingSteps, readOnboarding } from '../src/settings/onboarding.ts';

test('setup resolves a fresh or malformed checkpoint to the first unfinished step', () => {
  assert.deepEqual(readOnboarding({}), { cursor: 'provider', steps: {} });
  assert.deepEqual(readOnboarding({ onboardingStep: 'summary', 'onboarding:provider': 'skipped', 'onboarding:assistant': false }), {
    cursor: 'assistant', steps: { provider: 'skipped' },
  });
});

test('steps can be skipped, revisited, and finished in any order', () => {
  const stored = {};
  const mark = (step, status) => Object.assign(stored, finishOnboardingStep(readOnboarding(stored), step, status));
  mark('privacy', 'reviewed');
  assert.equal(readOnboarding(stored).cursor, 'documents');
  mark('documents', 'skipped');
  assert.equal(readOnboarding(stored).cursor, 'provider');
  for (const step of onboardingSteps.slice(0, -2)) mark(step, 'skipped');
  assert.equal(readOnboarding(stored).cursor, 'summary');
  stored.onboardingStep = 'documents';
  assert.equal(readOnboarding(stored).cursor, 'documents');
  mark('documents', 'reviewed');
  assert.equal(readOnboarding(stored).cursor, 'summary');
  assert.equal(readOnboarding(stored).steps.documents, 'reviewed');
  assert.equal(readOnboarding(stored).steps.provider, 'skipped');
});
