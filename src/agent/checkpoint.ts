import { browser } from 'wxt/browser';

// Persist progress only. Page text, prompts, tokens and approvals are deliberately ephemeral.
export async function checkpoint(tabId: number, id: string, step: number, state: string) {
  await browser.storage.session.set({ [`agent:${tabId}`]: { id, step, state, updated: Date.now() } });
}

export async function recoverCheckpoints() {
  const entries = await browser.storage.session.get(null);
  for (const [key, item] of Object.entries(entries)) {
    if (!key.startsWith('agent:') || !item || typeof item !== 'object' || !('state' in item)) continue;
    if (/^(started|deciding|ready|awaiting user|before:)/.test(String(item.state))) {
      await browser.storage.session.set({ [key]: { ...item, state: 'interrupted' } });
    }
  }
}
