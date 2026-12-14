import { demoFields, hasDemoSnapshot, inspectDemoForm, isDemoFixture, isDemoMessage } from '../protocol/demo-form';

export function createDemoFormHandler(showVerified: (inputs: HTMLInputElement[]) => void, clearFeedback: () => void) {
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

  let inspection: { snapshot: string; url: string; fields: ReturnType<typeof findFields> } | undefined;
  return (message: unknown) => {
    if (!isDemoFixture(location.href)) return;
    if (isDemoMessage(message, inspectDemoForm.type)) {
      clearFeedback();
      inspection = undefined;
      const fields = findFields();
      if (fields.some((field) => !field)) return { error: 'Could not find both editable demo fields.' };
      inspection = { snapshot: crypto.randomUUID(), url: location.href, fields };
      return { snapshot: inspection.snapshot };
    }

    if (!isDemoMessage(message, 'fill-demo-form') || !hasDemoSnapshot(message)) return;
    const current = inspection;
    if (!current || current.snapshot !== message.snapshot) return { error: 'Inspect the current demo page again.' };
    inspection = undefined;
    const fields = findFields();
    if (current.url !== location.href || fields.some((field, index) => {
      const previous = current.fields[index];
      return !field || field.input !== previous?.input || field.original !== previous.original;
    })) return { error: 'The demo fields changed. Run the demo again.' };

    // This fixture uses native inputs and has no form or submission handler.
    for (const field of fields) {
      if (field) field.input.value = field.value;
    }
    if (!fields.every((field) => field !== null && field.input.value === field.value)) {
      return { error: 'Could not verify both demo values.' };
    }
    showVerified(fields.flatMap((field) => field ? [field.input] : []));
    return { verified: true as const };
  };
}
