import { browser } from 'wxt/browser';
import {
  demoFields, hasDemoSnapshot, hasDemoTask, inspectDemoForm, isDemoFixture,
  isDemoMessage, startDemoForm, stopDemoForm, type DemoFormReply,
} from '../protocol/demo-form';

const prefix = 'demo-task:';
const interrupted = { error: 'Demo interrupted. Check the fields before trying again.' };
type Task = {
  taskId: string; tabId: number; documentId?: string; completed: number;
  cancellation: AbortController;
};

// Never replay an edit on wake: the worker may have died after writing but
// before receiving verification. A new run requires a new user gesture and inspection.
async function recover() {
  const entries = await browser.storage.session.get(null);
  await Promise.all(Object.entries(entries).map(async ([key, entry]) => {
    if (!key.startsWith(prefix) || !hasDemoTask(entry) || !('phase' in entry) ||
        !['inspecting', 'moving', 'writing'].includes(String(entry.phase))) return;
    await browser.storage.session.set({ [key]: { ...entry, phase: 'interrupted' } });
  }));
}

async function run(task: Task): Promise<DemoFormReply> {
  const { tabId, taskId, documentId, cancellation: { signal } } = task;
  // A frozen document in the back/forward cache may never reply.
  const cancelled = new Promise<void>((resolve) => {
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
  const target = { frameId: 0, ...(documentId ? { documentId } : {}) };
  async function save(phase: string) {
    await browser.storage.session.set({
      [prefix + tabId]: { taskId, phase, completed: task.completed, ...(documentId ? { documentId } : {}) },
    });
  }
  async function step(phase: string, message: object): Promise<unknown> {
    await save(phase);
    signal.throwIfAborted();
    const reply: unknown = await Promise.race([cancelled, browser.tabs.sendMessage(tabId, { ...message, taskId }, target)]);
    signal.throwIfAborted();
    if (reply && typeof reply === 'object' && 'error' in reply && typeof reply.error === 'string') {
      throw new DemoError(reply.error.slice(0, 200));
    }
    return reply;
  }

  try {
    const inspection = await step('inspecting', inspectDemoForm);
    if (!hasDemoSnapshot(inspection)) throw Error('Missing snapshot');
    for (const index of demoFields.keys()) {
      const field = { snapshot: inspection.snapshot, index };
      const ready = await step('moving', { ...field, type: 'move-demo-cursor' });
      if (!ready || typeof ready !== 'object' || !('ready' in ready) || ready.ready !== true) throw Error('Not ready');
      const result = await step('writing', { ...field, type: 'fill-demo-field' });
      if (!result || typeof result !== 'object' || !('verified' in result) || result.verified !== true) {
        throw Error('Unverified');
      }
      task.completed++;
    }
    await save('verified');
    return { verified: true };
  } catch (error) {
    await save(signal.reason ?? (error instanceof DemoError ? 'failed' : 'interrupted'));
    if (signal.reason === 'stopped') return { error: 'Stopped. Earlier edits were kept.' };
    return error instanceof DemoError ? { error: error.message } : interrupted;
  }
}

class DemoError extends Error {}

export function installDemoTasks() {
  const running = new Map<number, Task>();
  const recovered = recover().then(() => true, () => false);
  browser.tabs.onUpdated.addListener((tabId, change) => {
    const task = running.get(tabId);
    if (change.status === 'loading' || change.url) task?.cancellation.abort('interrupted');
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    const task = running.get(tabId);
    if (task && !task.cancellation.signal.aborted) task.cancellation.abort('closed');
    else void recovered.then(() => browser.storage.session.remove(prefix + tabId));
  });
  browser.runtime.onMessage.addListener((message: unknown, sender, respond) => {
    const tabId = sender.tab?.id;
    if (sender.id !== browser.runtime.id || tabId === undefined || sender.frameId !== 0 ||
        !sender.url || !isDemoFixture(sender.url) || !hasDemoTask(message)) return;
    const current = running.get(tabId);
    if (isDemoMessage(message, stopDemoForm.type)) {
      if (current?.taskId === message.taskId && current.documentId === sender.documentId) current.cancellation.abort('stopped');
      respond(true);
      return;
    }
    if (!isDemoMessage(message, startDemoForm.type)) return;
    if (current) {
      respond({ error: 'The demo is already running in this tab.' });
      return;
    }
    const cancellation = new AbortController();
    const task: Task = { tabId, taskId: message.taskId, documentId: sender.documentId, completed: 0, cancellation };
    running.set(tabId, task);
    const timer = setTimeout(() => cancellation.abort('interrupted'), 10000);
    void recovered.then(async (ok) => {
      try {
        return ok ? await run(task) : interrupted;
      } finally {
        clearTimeout(timer);
        running.delete(tabId);
        if (cancellation.signal.reason === 'closed') await browser.storage.session.remove(prefix + tabId);
      }
    }).then(respond, () => respond(interrupted));
    return true;
  });
}
