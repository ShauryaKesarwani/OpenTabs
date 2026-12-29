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
    if (!control.name && control.type === 'text' && !control.getClientRects().length) continue;
    if (control.type !== 'hidden' || control.name === field.name ||
        /password|token|secret|auth|credential|email|session|csrf/i.test(control.name)) return;
    if (control.name) params.append(control.name, control.value);
  }
  url.search = params.toString();
  if (url.href.length > 4096) return;
  return { form, button, destination: url.href };
}
