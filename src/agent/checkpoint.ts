import { browser } from 'wxt/browser';

// Persist progress only. Page text, prompts, tokens and approvals are deliberately ephemeral.
export async function checkpoint(tabId: number, id: string, step: number, state: string, documentKey?: string) {
  const planning = step === 0 && (state === 'started' || state === 'deciding');
  await browser.storage.session.set({ [`agent:${tabId}`]: {
    id, step, state, updated: Date.now(), ...(planning && documentKey && { documentKey }),
  } });
}

export async function recoverCheckpoints() {
  const entries = await browser.storage.session.get(null);
  for (const [key, item] of Object.entries(entries)) {
    if (!key.startsWith('agent:') || !item || typeof item !== 'object' || !('state' in item)) continue;
    if (/^(started|deciding|ready|awaiting user|before:)/.test(String(item.state))) {
      const planning = 'step' in item && item.step === 0 && /^(started|deciding)$/.test(String(item.state));
      await browser.storage.session.set({ [key]: { ...item, state: planning ? 'restartable' : 'interrupted' } });
    }
  }
}

// Only a lost initial read/decision can be reconstructed by the surviving original panel.
export async function canRestart(tabId: number, id: string, documentKey: string) {
  const key = `agent:${tabId}`;
  const item = (await browser.storage.session.get(key))[key];
  return !!item && typeof item === 'object' && 'state' in item && item.state === 'restartable' &&
    'documentKey' in item && item.documentKey === documentKey && 'step' in item && item.step === 0 &&
    'id' in item && item.id === id && 'updated' in item && typeof item.updated === 'number' &&
    Date.now() - item.updated < 60000;
}
