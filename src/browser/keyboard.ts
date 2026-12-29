import { inspectTarget, type Target } from './page-context.ts';
import type { PageAction } from '../protocol/page-tools';

type Key = Extract<PageAction, { tool: 'press' }>['key'];

// Native search submissions go through the search executor, including the
// navigation handoff. Synthetic key events alone don't trigger browser defaults.
export function pressControl(target: Target, key: Key) {
  if (target.role === 'select') return { error: 'Use select for native lists.' };
  const element = target.element;
  const activate = key === 'Enter' || key === 'Space';
  if (target.role === 'textbox' && activate &&
      (key === 'Space' || target.search || target.form ||
        !element.matches('[role=combobox],[role=searchbox],input[type=search],[aria-autocomplete]'))) {
    return { error: 'Unsupported activation.' };
  }
  if (target.role === 'button' && activate) {
    element.click();
    return { dispatched: true, method: 'activate' };
  }

  const url = location.href;
  element.focus({ preventScroll: true });
  const fresh = inspectTarget(element);
  if (document.activeElement !== element || location.href !== url || !fresh || fresh.signature !== target.signature ||
      fresh.parent !== target.parent || fresh.form !== target.form || fresh.label !== target.label ||
      fresh.original !== target.original || fresh.role !== target.role) {
    return { stale: true, reason: 'identity', error: 'Target changed on focus.' };
  }
  const before = element.getAttribute('aria-activedescendant');
  const textbox = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element : undefined;
  const start = textbox?.selectionStart;
  const end = textbox?.selectionEnd;
  const event = (type: string) => new KeyboardEvent(type, {
    key, code: key, bubbles: true, cancelable: true, composed: true,
  });
  const prevented = !element.dispatchEvent(event('keydown'));
  if (!prevented && textbox && start != null && end != null && document.activeElement === textbox &&
      textbox.selectionStart === start && textbox.selectionEnd === end && textbox.value === target.original) {
    const position = key === 'Home' ? 0 : key === 'End' ? textbox.value.length :
      key === 'ArrowLeft' ? Math.max(0, start - Number(start === end)) :
      key === 'ArrowRight' ? Math.min(textbox.value.length, end + Number(start === end)) : undefined;
    if (position !== undefined) textbox.setSelectionRange(position, position);
  }
  if (element.isConnected && location.href === url) element.dispatchEvent(event('keyup'));
  return { dispatched: true, prevented, activeOptionChanged: before !== element.getAttribute('aria-activedescendant') };
}
