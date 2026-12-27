const excluded = [
  'opentabs-assistant', 'script', 'style', 'noscript', 'template', 'iframe', 'object',
  'select', 'option', 'datalist', 'output', '[contenteditable]', '[hidden]', '[inert]',
  '[aria-hidden="true" i]', '[data-private]', '[data-sensitive]', '[role="textbox"]',
].join(',');

const sensitive = /password|passcode|passkey|passwd|pwd|secret|token|credential|api.?key|otp|one.?time|verification|security.?code|captcha|credit|debit|card|payment|bank|iban|cvv|cvc|cc-|ssn|social.?security|authenticat|log.?in|sign.?in|user.?name|recovery|private|pin\b/i;
const benign = /^(?:show more|show less|load more|show details|hide details|expand|collapse|toggle details|open menu|close menu|next page|previous page|preview|filter|sort|search|increment|decrement|click me)$/i;

function compact(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

function visible(element: Element) {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 &&
    rect.top < innerHeight && rect.left < innerWidth &&
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

function nameOf(element: HTMLElement | undefined) {
  if (!element || !visible(element) || element.closest(excluded) ||
      element.querySelector(`${excluded},textarea,select,button`)) return '';
  return compact(element.innerText);
}

export function inspectTarget(element: Element) {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ||
        element instanceof HTMLButtonElement)) return;
  if (element.closest(`${excluded},:disabled,[readonly],[aria-disabled="true" i],a`) ||
      !visible(element) || getComputedStyle(element).pointerEvents === 'none') return;

  const button = element instanceof HTMLButtonElement;
  const label = button ? nameOf(element) :
    compact(element.getAttribute('aria-label') || nameOf(element.labels?.[0]) || element.placeholder);
  const metadata = Array.from(element.attributes, attr => attr.name === 'value' ? '' : attr.value).join(' ');
  if (!label || label.length > 100 || sensitive.test(`${label} ${metadata}`)) return;

  if (button) {
    // No form controls, declarative commands, inline handlers or free-form action names.
    if (element.form || (element.hasAttribute('type') && element.type !== 'button') ||
        element.closest('form,label,[onclick]') ||
        element.matches('[form],[formaction],[command],[popovertarget],[aria-labelledby]') ||
        !benign.test(label) || (element.ariaLabel && element.ariaLabel !== label)) return;
    return { role: 'button' as const, label, element };
  }

  if (!['text', 'search', 'textarea', 'email'].includes(element.type) ||
      element.matches('[aria-labelledby],[inputmode=numeric],[oninput],[onchange]') ||
      sensitive.test(nameOf(element.labels?.[0])) ||
      !['', 'off', 'on'].includes(element.autocomplete) ||
      element.form?.querySelector('input[type=password i],input[autocomplete=one-time-code i]')) return;
  return { role: 'textbox' as const, label, element, original: element.value };
}

export type Target = NonNullable<ReturnType<typeof inspectTarget>>;

// Walk text nodes rather than serializing HTML or reading form values into context.
export function readContext(handles: Map<string, Target>) {
  const elements: { id: string; role: Target['role']; label: string }[] = [];
  let text = '';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let i = 0; i < 5000; i++) {
    const node = walker.nextNode();
    if (!node) break;
    if (node instanceof Element && handles.size < 40) {
      const target = inspectTarget(node);
      if (!target) continue;
      const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), n =>
        n.toString(16).padStart(8, '0')).join('');
      handles.set(id, target);
      elements.push({ id, role: target.role, label: target.label });
    } else if (node instanceof Text && text.length < 3000 && node.parentElement &&
               !node.parentElement.closest(`${excluded},input,textarea,button,label`)) {
      const part = compact(node.data.slice(0, 3000));
      if (part && !sensitive.test(part) && visible(node.parentElement)) {
        text = `${text} ${part}`.trim().slice(0, 3000);
      }
    }
  }
  return { text, elements };
}
