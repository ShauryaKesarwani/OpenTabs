import { browser } from 'wxt/browser';
import { z } from '../protocol/schema';
import { withLearningLock } from './learning';
import { pageDetails, type PageDetail } from '../agent/compact';

export async function getPageDetail(): Promise<PageDetail> {
  const { pageDetail } = await browser.storage.local.get('pageDetail');
  return z.enum(pageDetails).safeParse(pageDetail).data ?? 'balanced';
}

// On unless the user turned it off (null). Matching runs locally and notes stay private until shared.
export async function enableLearningByDefault() {
  await withLearningLock(async () => {
    const { learningEpoch } = await browser.storage.local.get('learningEpoch');
    if (learningEpoch === undefined) await browser.storage.local.set({ learningEpoch: crypto.randomUUID() });
  });
}

export type SpeakReplies = 'voice' | 'always' | 'never';
export async function getSpeakReplies(): Promise<SpeakReplies> {
  const { speakReplies } = await browser.storage.local.get('speakReplies');
  return z.enum(['voice', 'always', 'never']).safeParse(speakReplies).data ?? 'voice';
}
