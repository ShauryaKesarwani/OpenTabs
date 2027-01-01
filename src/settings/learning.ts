import { browser } from 'wxt/browser';
import { learningSettings, permits, readPolicy, type LearningSettings, type Policy, type Source } from '../memory/policy';

const keys = ['learningEpoch', 'learnFacts', 'learnNavigation', 'learningPaused', 'learnJournal',
  'learningRevision', 'learningAllow', 'learningBlock', 'reviewInterval', 'personality'];

export async function getPolicy() {
  return readPolicy(await browser.storage.local.get(keys));
}

// One extension-origin lock across options pages and the worker. Hold it through
// IDB commit so a completed pause/block cannot be followed by an older write.
export function withLearningLock<T>(work: () => Promise<T>) {
  return navigator.locks.request('opentabs-learning', work);
}

export function savePolicy(previous: Policy, patch: Partial<LearningSettings>) {
  return withLearningLock(async () => {
    const { revision, ...current } = await getPolicy();
    if (previous.revision !== revision) throw Error('Settings changed. Reload before saving.');
    const next = learningSettings.parse({ ...current, ...patch });
    await browser.storage.local.set({
      learningEpoch: next.preferences ? crypto.randomUUID() : null,
      learningPaused: next.paused, learnFacts: next.facts, learnNavigation: next.navigation,
      learnJournal: next.journal, reviewInterval: next.interval,
      learningAllow: next.allow, learningBlock: next.block, personality: next.personality,
      learningRevision: crypto.randomUUID(),
    });
    return getPolicy();
  });
}

export interface LearningScope extends Source { revision: string }

export async function learningScope(source: Source): Promise<LearningScope | undefined> {
  const policy = await getPolicy();
  return permits(policy, source) ? { ...source, revision: policy.revision } : undefined;
}

// The page that started the request and the destination must both be eligible.
// A resumed or reconnected turn has no reliable source and carries no scope.
export function learnIfAllowed<T>(source: LearningScope | undefined, url: string, save: (policy: Policy) => Promise<T>) {
  return withLearningLock(async () => {
    if (!source) return;
    const policy = await getPolicy();
    if (source.revision !== policy.revision || !permits(policy, source) || !permits(policy, { ...source, url })) return;
    return save(policy);
  });
}
