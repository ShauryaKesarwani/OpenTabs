import { browser } from 'wxt/browser';
import { hasDemoSnapshot, inspectDemoForm, type DemoFormReply } from '../protocol/demo-form';

const running = new Set<number>();

function demoError(reply: unknown, fallback: string) {
  return { error: reply && typeof reply === 'object' && 'error' in reply && typeof reply.error === 'string'
    ? reply.error.slice(0, 200) : fallback };
}

export async function runDemoForm(tabId: number, documentId?: string): Promise<DemoFormReply> {
  if (running.has(tabId)) return { error: 'The demo is already running in this tab.' };
  running.add(tabId);
  const target = { frameId: 0, ...(documentId ? { documentId } : {}) };
  try {
    const inspection: unknown = await browser.tabs.sendMessage(tabId, inspectDemoForm, target);
    if (!hasDemoSnapshot(inspection)) return demoError(inspection, 'Could not inspect the demo fields.');
    const result: unknown = await browser.tabs.sendMessage(tabId, {
      type: 'fill-demo-form', snapshot: inspection.snapshot,
    }, target);
    return result && typeof result === 'object' && 'verified' in result && result.verified === true
      ? { verified: true } : demoError(result, 'Could not verify the demo fields.');
  } catch {
    return { error: 'The demo page could not be reached. Check the fields before running the demo again.' };
  } finally {
    running.delete(tabId);
  }
}
