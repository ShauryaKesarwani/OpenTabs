import { keyPresses, parseChord, plainKey, type Chord, type KeyPress } from '../protocol/keys.ts';

export type Textbox = HTMLInputElement | HTMLTextAreaElement | HTMLElement;
const isField = (e: Element | null): e is HTMLInputElement | HTMLTextAreaElement =>
  e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement;

export const valueOf = (field: Element) => isField(field) ? field.value : (field as HTMLElement).innerText.trim();

export function focused(): Element | null {
  let element = document.activeElement;
  while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
  return element;
}

// Browsers hold back focus events while their window is in the background. Pages still need them.
export function focusOn(element: HTMLElement) {
  const last = focused();
  if (last === element) return;
  element.focus({ preventScroll: true });
  if (document.hasFocus() || focused() !== element) return;
  const send = (target: Element, type: string, relatedTarget: Element | null) =>
    target.dispatchEvent(new FocusEvent(type, { bubbles: type.startsWith('focus') && type !== 'focus', composed: true, relatedTarget }));
  if (last && last !== document.body) for (const type of ['blur', 'focusout']) send(last, type, element);
  for (const type of ['focus', 'focusin']) send(element, type, last);
}

export function hitTest(x: number, y: number) {
  let hit = document.elementFromPoint(x, y);
  while (hit?.shadowRoot) {
    const inner = hit.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === hit) break;
    hit = inner;
  }
  return hit;
}

export async function until(ready: () => boolean, ms: number) {
  const end = performance.now() + ms;
  while (!ready() && performance.now() < end) await new Promise(resolve => setTimeout(resolve, 40));
  return ready();
}

// Send the whole pointer sequence at the visible centre. Many widgets open on pointerdown
// or mousedown and ignore a bare click().
export function clickElement(element: HTMLElement) {
  let rect = element.getBoundingClientRect();
  if (rect.top < 0 || rect.left < 0 || rect.bottom > innerHeight || rect.right > innerWidth) {
    element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    rect = element.getBoundingClientRect();
  }
  const clientX = rect.left + rect.width / 2;
  const clientY = rect.top + rect.height / 2;
  const hit = hitTest(clientX, clientY);
  clickPoint(hit && element.contains(hit) ? hit : element, clientX, clientY);
}

export function clickPoint(target: Element, clientX: number, clientY: number, right = false) {
  const button = right ? 2 : 0;
  const mouse = { bubbles: true, cancelable: true, composed: true, clientX, clientY, button, detail: 1 };
  const pointer = { ...mouse, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  target.dispatchEvent(new PointerEvent('pointerover', { ...pointer, button: -1 }));
  target.dispatchEvent(new MouseEvent('mouseover', { ...mouse, button: 0 }));
  target.dispatchEvent(new PointerEvent('pointermove', { ...pointer, button: -1 }));
  target.dispatchEvent(new MouseEvent('mousemove', { ...mouse, button: 0 }));
  const buttons = right ? 2 : 1;
  target.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons }));
  if (target.dispatchEvent(new MouseEvent('mousedown', { ...mouse, buttons }))) {
    const focusable = target.closest<HTMLElement>('a[href],button,input,select,textarea,[tabindex],[contenteditable]');
    if (focusable) focusOn(focusable);
  }
  if (right) target.dispatchEvent(new PointerEvent('contextmenu', { ...pointer, buttons }));
  target.dispatchEvent(new PointerEvent('pointerup', pointer));
  target.dispatchEvent(new MouseEvent('mouseup', mouse));
  if (target.isConnected) target.dispatchEvent(right ? new PointerEvent('auxclick', pointer) : new MouseEvent('click', mouse));
}

function sendKey(target: Element, type: string, { keyCode, ...press }: KeyPress) {
  return target.dispatchEvent(new KeyboardEvent(type, { ...press, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true } as KeyboardEventInit));
}

// Returns whether the page handled the keys itself. Keys of a chord go down in order and stay down together.
function keysDown(target: Element, chord: Chord) {
  let handled = false;
  for (const press of keyPresses(chord)) {
    const writes = (press.key.length === 1 || press.key === 'Enter') && !press.ctrlKey && !press.altKey && !press.metaKey;
    if (!sendKey(target, 'keydown', press) || (writes && !sendKey(target, 'keypress', press))) handled = true;
  }
  return handled;
}
function keysUp(target: Element, chord: Chord) {
  for (const press of keyPresses(chord).reverse()) sendKey(target, 'keyup', press);
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Games and page shortcuts listen on the document. No control is activated, so nothing is submitted.
export async function pressOnPage(keys: string[], stop: () => boolean) {
  let pressed = 0;
  for (const text of keys) {
    if (pressed) await pause(40);
    if (stop()) break;
    const chord = parseChord(text)!;
    const active = focused();
    const inner = active?.matches('iframe') ? (active as HTMLIFrameElement).contentDocument?.body : undefined;
    const target = active?.matches('canvas') ? active : inner ?? document.body;
    const handled = keysDown(target, chord);
    // Games poll which keys are down once a frame.
    await pause(60);
    keysUp(target, chord);
    const key = plainKey(chord);
    if (!handled && (key === 'PageDown' || key === 'PageUp')) window.scrollBy({ top: innerHeight * (key === 'PageDown' ? .8 : -.8), behavior: 'instant' });
    pressed++;
  }
  return { dispatched: true, ...(pressed < keys.length && { stoppedAfter: pressed }) };
}

// A key can change what the next one would activate, so the caller rechecks the control in between.
export async function pressKeys(element: HTMLElement, keys: string[], unchanged: () => boolean) {
  let result = pressKey(element, keys[0]!);
  for (const [index, key] of keys.slice(1).entries()) {
    await pause(40);
    if (!unchanged()) return { ...result, stoppedAfter: index + 1 };
    result = { ...result, ...pressKey(element, key) };
  }
  return result;
}

// Synthetic keys do not trigger browser defaults, so reproduce the few that matter.
export function pressKey(element: HTMLElement, text: string) {
  const chord = parseChord(text)!;
  const key = plainKey(chord);
  focusOn(element);
  const before = element.getAttribute('aria-activedescendant');
  const handled = keysDown(element, chord);
  let submitted = false;
  if (!handled && key && element.isConnected) {
    const field = isField(element) ? element : undefined;
    const text = field && !['checkbox', 'radio', 'button', 'submit'].includes(field.type);
    if ((key === 'Enter' && !text && !element.isContentEditable) || (key === 'Space' && !text && !element.isContentEditable)) {
      clickElement(element);
    } else if (key === 'Enter' && field?.form && (field instanceof HTMLInputElement ||
        field.matches('[role=combobox],[role=searchbox],[enterkeyhint=search],form[role=search] *'))) {
      // Search boxes are often a one-line textarea, where Enter alone would add a line break.
      submitted = true;
      const button = field.form.querySelector<HTMLElement>('button:not([type]):not(:disabled),[type=submit]:not(:disabled)');
      if (button) button.click();
      else HTMLFormElement.prototype.requestSubmit.call(field.form);
    } else if (key === 'Tab') element.blur();
    else if (key === 'PageDown' || key === 'PageUp') {
      window.scrollBy({ top: innerHeight * (key === 'PageDown' ? .8 : -.8), behavior: 'instant' });
    } else if (field && text) editKey(field, key);
  }
  if (element.isConnected) keysUp(element, chord);
  return { dispatched: true, ...(submitted && { submitted }),
    ...(before !== element.getAttribute('aria-activedescendant') && { activeOptionChanged: true }) };
}

function editKey(field: HTMLInputElement | HTMLTextAreaElement, key: string) {
  const { selectionStart: start, selectionEnd: end, value } = field;
  if (start === null || end === null) return;
  if (key === 'Backspace' || key === 'Delete') {
    const from = start === end && key === 'Backspace' ? Math.max(0, start - 1) : start;
    const to = start === end && key === 'Delete' ? end + 1 : end;
    setValue(field, value.slice(0, from) + value.slice(to), 'deleteContentBackward');
    field.setSelectionRange(from, from);
    return;
  }
  const position = key === 'Home' ? 0 : key === 'End' ? value.length :
    key === 'ArrowLeft' ? Math.max(0, start - Number(start === end)) :
    key === 'ArrowRight' ? Math.min(value.length, end + Number(start === end)) : undefined;
  if (position !== undefined) field.setSelectionRange(position, position);
}

// Use the native setter so framework-controlled inputs notice the change through their input handler.
function setValue(field: HTMLInputElement | HTMLTextAreaElement, text: string, inputType = 'insertText') {
  const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, text);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType, data: text }));
}

export function enterText(field: Textbox, text: string) {
  if (!isField(field)) {
    field.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(field);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    // The only way to edit rich text through the editor's own input handling.
    document.execCommand('insertText', false, text);
    return;
  }
  field.dispatchEvent(new KeyboardEvent('keydown', { key: text.at(-1) ?? 'Backspace', bubbles: true, composed: true, cancelable: true }));
  setValue(field, text);
  field.dispatchEvent(new KeyboardEvent('keyup', { key: text.at(-1) ?? 'Backspace', bubbles: true, composed: true }));
  if (!['text', 'search', 'textarea'].includes(field.type)) field.dispatchEvent(new Event('change', { bubbles: true }));
}
