export const onboardingSteps = ['provider', 'assistant', 'access', 'import', 'sample', 'privacy', 'documents'] as const;
export const onboardingCursorKey = 'onboardingStep';

export type OnboardingStep = typeof onboardingSteps[number];
export type OnboardingCursor = OnboardingStep | 'summary';
type StepStatus = 'reviewed' | 'skipped';

function statusKey(step: OnboardingStep) {
  return `onboarding:${step}`;
}

export const onboardingKeys = [onboardingCursorKey, ...onboardingSteps.map(statusKey)];

export function readOnboarding(saved: Record<string, unknown>) {
  const stored = saved[onboardingCursorKey];
  const steps: Partial<Record<OnboardingStep, StepStatus>> = {};
  for (const step of onboardingSteps) {
    const status = saved[statusKey(step)];
    if (status === 'reviewed' || status === 'skipped') steps[step] = status;
  }
  const cursor: OnboardingCursor = onboardingSteps.find(step => step === stored)
    ?? onboardingSteps.find(step => !steps[step]) ?? 'summary';
  return { cursor, steps };
}

export function finishOnboardingStep(progress: ReturnType<typeof readOnboarding>, step: OnboardingStep, status: StepStatus) {
  const index = onboardingSteps.indexOf(step);
  const subsequent = [...onboardingSteps.slice(index + 1), ...onboardingSteps.slice(0, index)];
  const next = subsequent.find(candidate => !progress.steps[candidate]) ?? 'summary';
  // Separate keys let two Settings tabs update different step results without overwriting each other.
  return { [onboardingCursorKey]: next, [statusKey(step)]: status };
}
