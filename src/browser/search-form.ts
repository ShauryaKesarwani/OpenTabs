// A narrowly scoped native GET search, never a generic form submission.
export function searchForm(field: HTMLInputElement | HTMLTextAreaElement) {
  const form = field.form;
  if (!form || !(form.elements instanceof HTMLFormControlsCollection) || typeof form.action !== 'string' ||
      form.method !== 'get' || (form.target && form.target !== '_self') ||
      document.querySelector('base[target]') || !['text', 'textarea', 'search'].includes(field.type) ||
      !/^(q|query|search|keywords|term)$/i.test(field.name) ||
      !URL.canParse(form.action) || !field.validity.valid || /[\r\n]/.test(field.value)) return;
  const url = new URL(form.action);
  if (url.origin !== location.origin || url.username || url.password || url.hash ||
      !(/\/search\/?$/i.test(url.pathname) || form.matches('[role=search]') || field.type === 'search')) return;
  let button: HTMLButtonElement | HTMLInputElement | undefined;
  const params = new URLSearchParams();
  const controls = Array.from(form.elements);
  if (controls.length > 50) return;
  for (const control of controls) {
    if (control.matches(':disabled')) continue;
    if (control === field) {
      params.append(field.name, field.value);
      continue;
    }
    if (control instanceof HTMLFieldSetElement || control instanceof HTMLOutputElement) continue;
    if (control instanceof HTMLInputElement && ['checkbox','radio'].includes(control.type) && !control.checked) continue;
    if (!(control instanceof HTMLInputElement || control instanceof HTMLButtonElement)) return;
    if (control.type === 'button' || control.type === 'reset') continue;
    if (control.type === 'submit') {
      const label = control.ariaLabel || (control instanceof HTMLInputElement ? control.value : control.innerText) || control.title;
      if (!button && /^(?:[\w-]+ )?search$/i.test(label.trim()) &&
          control.getClientRects().length && getComputedStyle(control).visibility === 'visible' &&
          !control.closest('[hidden],[inert],[aria-hidden=true i]') &&
          !/password|token|secret|auth|credential|email|session|csrf/i.test(control.name) &&
          !control.matches('[formaction],[formmethod],[formtarget],[formnovalidate],[onclick]')) {
        button = control;
        if (control.name) params.append(control.name, control.value);
      }
      continue;
    }
    if (!control.name && ['text','search'].includes(control.type) && !control.hasAttribute('dirname')) continue;
    if (control.type !== 'hidden' || control.name === field.name ||
        /password|token|secret|auth|credential|email|session|csrf/i.test(control.name)) return;
    if (control.name) params.append(control.name, control.value);
  }
  url.search = params.toString();
  if (url.href.length > 4096) return;
  return { form, button, destination: url.href };
}

// A page can handle either the click or submit itself (e.g. updating results
// in place). Observe cancellation instead of dispatching a second action.
export function dispatchSearch({ form, button }: NonNullable<ReturnType<typeof searchForm>>) {
  const events: Event[] = [];
  const capture = (event: Event) => { events.push(event); };
  form.addEventListener('submit', capture, true);
  button?.addEventListener('click', capture, true);
  try {
    if (button) button.click();
    else HTMLFormElement.prototype.requestSubmit.call(form);
  } finally {
    form.removeEventListener('submit', capture, true);
    button?.removeEventListener('click', capture, true);
  }
  const submission = events.find(event => event.type === 'submit');
  return { dispatched: true, method: button ? 'click' : 'requestSubmit',
    intercepted: !submission || submission.defaultPrevented };
}
