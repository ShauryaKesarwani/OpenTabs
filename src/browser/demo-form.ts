import { demoFields, hasDemoSnapshot, hasDemoTask, inspectDemoForm, isDemoFixture, isDemoMessage } from '../protocol/demo-form';
import { newId } from '../ui/agent-client';

// Invalidate locally before the Stop message makes a round trip to the worker.
let activeTask: string | undefined;
let discard = () => {};

export function beginDemo() {
  discard();
  activeTask = newId();
  return activeTask;
}

export function endDemo(taskId: string, verified = false) {
  if (taskId !== activeTask) return;
  activeTask = undefined;
  if (!verified) discard();
}

function findFields() {
  return demoFields.map(({ id, label, value }) => {
    const input = document.getElementById(id);
    if (!(input instanceof HTMLInputElement) || !input.closest('#demo-form') || input.form ||
        input.type !== (id === 'demo-email' ? 'email' : 'text') ||
        input.matches(':disabled,[readonly]') || input.getClientRects().length === 0 ||
        getComputedStyle(input).visibility !== 'visible' ||
        !Array.from(input.labels ?? []).some((element) => element.textContent.trim() === label)) return null;
    return { input, original: input.value, value };
  });
}

type Arrival = { onTarget: () => boolean; highlight: () => void };

export function createDemoFormHandler(move: (input: HTMLInputElement) => Promise<Arrival>, clearFeedback: () => void) {
  let inspection: {
    snapshot: string; url: string; fields: ReturnType<typeof findFields>; index: number;
    arrived?: Arrival; moving?: boolean;
  } | undefined;
  discard = () => {
    inspection = undefined;
    clearFeedback();
  };
  window.addEventListener('pagehide', () => {
    activeTask = undefined;
    discard();
  });

  return (message: unknown) => {
    if (!hasDemoTask(message) || message.taskId !== activeTask || !isDemoFixture(location.href)) return;
    if (isDemoMessage(message, inspectDemoForm.type)) {
      discard();
      const fields = findFields();
      if (fields.some((field) => !field)) return { error: 'Could not find both editable demo fields.' };
      inspection = { snapshot: newId(), url: location.href, fields, index: 0 };
      return { snapshot: inspection.snapshot };
    }

    const current = inspection;
    if (!current || !hasDemoSnapshot(message) || current.snapshot !== message.snapshot ||
        !('index' in message) || message.index !== current.index || current.moving) return;
    const field = current.fields[current.index];
    if (!field || document.hidden || current.url !== location.href || findFields().some((item, index) => {
      const previous = current.fields[index];
      return !item || item.input !== previous?.input || item.original !== previous.original;
    })) return { error: 'The demo page changed. Check the fields before trying again.' };

    if (isDemoMessage(message, 'move-demo-cursor') && !current.arrived) {
      current.moving = true;
      return move(field.input).then((arrived) => {
        if (inspection !== current) return { interrupted: true };
        current.moving = false;
        current.arrived = arrived;
        return { ready: true };
      }, () => inspection === current
        ? { error: 'Demo interrupted. Check the fields before trying again.' }
        : { interrupted: true });
    }

    // Only a fresh worker command after arrival may commit this one edit.
    if (!isDemoMessage(message, 'fill-demo-field') || !current.arrived) return;
    const { onTarget, highlight } = current.arrived;
    current.arrived = undefined;
    if (!onTarget()) return { error: 'The demo field moved. Check the page and try again.' };
    field.input.value = field.value;
    if (field.input.value !== field.value) return { error: 'Could not verify the demo value.' };
    field.original = field.value;
    current.index++;
    if (current.index === demoFields.length) inspection = undefined;
    highlight();
    return { verified: true as const };
  };
}
