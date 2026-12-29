import { computeAccessibleName, getRole, isDisabled } from 'dom-accessibility-api';
import { travelField } from '../agent/travel.ts';
import type { PageAction } from '../protocol/page-tools.ts';
import { articleText } from './page-text.ts';
import { searchForm } from './search-form.ts';

const excluded = [
  'opentabs-assistant', 'script', 'style', 'noscript', 'template', 'iframe', 'object',
  'option', 'datalist', 'output', '[contenteditable]', '[hidden]', '[inert]',
  '[aria-hidden="true" i]', '[data-private]', '[data-sensitive]', '[role="textbox"]:not(input,textarea)',
].join(',');

const sensitive = /password|passcode|passkey|passwd|pwd|secret|token|credential|api.?key|otp|one.?time|verification|security.?code|captcha|credit|debit|card|payment|bank|iban|cvv|cvc|cc-|ssn|social.?security|authenticat|log.?in|sign.?in|user.?name|recovery|private|pin\b/i;
const benign = /^(?:show more|show less|load more|show details|hide details|expand|collapse|toggle details|open menu|close menu|(?:go to )?(?:next|previous) (?:page|month)|calendar|chart|preview|filter|sort|search|find flights|search flights|increment|decrement|click me)$/i;
const calendarDay = /^(?:(?:mon|tue|wed|thu|fri|sat|sun)\w*,? )?(?:\d{1,2} )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*(?: \d{1,2},?)? 20\d\d$/i;
const consequential = /\b(?:buy|purchase|book|reserve|order|pay|checkout|send|post|publish|delete|remove|erase|reset|confirm|approve|accept|agree|subscribe|unsubscribe|save|download|upload|install|transfer|share|submit|apply|authorize|connect|sign|log|join|register|cancel|follow|invite|allow|grant|place bid)\b/i;

function compact(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

function visible(element: Element, anywhere = false) {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && (anywhere || (rect.bottom > 0 && rect.right > 0 &&
    rect.top < innerHeight && rect.left < innerWidth)) &&
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

function nameOf(element: HTMLElement | undefined) {
  if (!element || !visible(element) || element.closest(excluded) ||
      element.querySelector(`${excluded},textarea,select,button`)) return '';
  return compact(element.innerText);
}

// Expose labels for unsupported widgets only on a focused interactive read.
// They have no handles and cannot be passed to the executor.
function describeWidget(node: Element) {
  if (!(node instanceof HTMLElement) || !node.matches('button,[role="button"],[role="combobox"],[role="tab"],[role="option"],[role="switch"]') ||
      node.matches('input,select,textarea') || !visible(node)) return;
  const label = compact(node.ariaLabel || nameOf(node));
  const role = getRole(node);
  if (label && role && label.length <= 100 && !sensitive.test(label)) return { role, label };
}

export function inspectTarget(element: Element) {
  if (!(element instanceof HTMLElement)) return;
  const inputButton = element instanceof HTMLInputElement && element.type === 'button';
  const field = (element instanceof HTMLInputElement && !inputButton) || element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement ? element : undefined;
  const native = element instanceof HTMLButtonElement || inputButton ? element : undefined;
  if (!field && !native && !element.matches('summary,[role=button],[role=option],[role=tab],[role=menuitem]')) return;
  if (element.closest(`${excluded},:disabled,[readonly],[aria-disabled="true" i],a`) ||
      !visible(element) || getComputedStyle(element).pointerEvents === 'none') return;

  const labelled = element.hasAttribute('aria-labelledby') ? computeAccessibleName(element) : '';
  const label = !field ? compact(labelled || element.ariaLabel || nameOf(element) || computeAccessibleName(element) || element.title) :
    compact(labelled || element.getAttribute('aria-label') || nameOf(field.labels?.[0]) ||
      (field.labels?.length ? computeAccessibleName(field) : '') || element.getAttribute('placeholder') ||
      (getRole(element) === 'searchbox' ? 'Search' : ''));
  const metadata = ['id','name','type','autocomplete','placeholder','aria-label','title','data-testid']
    .map(key => element.getAttribute(key)).join(' ');
  if (!label || label.length > 100 || sensitive.test(`${label} ${metadata}`)) return;
  const scope = {
    parent: element.parentElement, form: field?.form ?? native?.form ?? null,
    signature: JSON.stringify([metadata, field?.type, field?.form?.action, field?.form?.method,
      element.getAttribute('aria-activedescendant'), element.getAttribute('aria-expanded'),
      element.id, element.getAttribute('name'), element.getAttribute('autocomplete'),
      element.getAttribute('role'), element.getAttribute('aria-controls'), element.getAttribute('maxlength'),
      element.closest('fieldset')?.querySelector('legend')?.textContent]),
  };

  if (!field) {
    // Only non-submitting widget controls can be used inside forms.
    const option = element.matches('[role=option]') && element.closest('[role=listbox]') &&
      /^[\p{L}\d ,.'’()–-]{1,80}$/u.test(label) && !/buy|pay|delete|submit|book|confirm|send/i.test(label);
    const visibleLabel = compact(element.innerText);
    const searchControl = /^(?:search|search flights|find flights|show results|search results)$/i.test(label);
    const picker = !!travelField(label) && !/pay|buy|delete|book|submit|confirm|send|account|log in/i.test(label);
    const day = calendarDay.test(label);
    if ((native && (native.form || native.hasAttribute('type')) && native.type !== 'button') ||
        (element.closest('form') && !(option || picker || day || searchControl || /^(?:next|previous) month$/i.test(label))) ||
        element.closest('label,[onclick],form:has(input[type=password i])') ||
        element.matches('[form],[formaction],[command],[popovertarget],[href]') ||
        element.querySelector('a,input,textarea,button,select') ||
        (element.matches('[role=option]') && !option) ||
        consequential.test(`${label} ${visibleLabel} ${inputButton ? native?.value : ''}`) ||
        !(option || picker || benign.test(label) || day || searchControl || native ||
          element.matches('summary,[role=button],[role=tab],[role=menuitem]')) ||
        (visibleLabel && visibleLabel !== label && !/^[^\p{L}\d]+$/u.test(visibleLabel) && !(day && /^\d{1,2}$/.test(visibleLabel)) &&
          !(picker && label.includes(visibleLabel)))) return;
    return { ...scope, role: 'button' as const, label, element, option: !!option, original: native?.value ?? visibleLabel };
  }

  if (element instanceof HTMLSelectElement) {
    if (element.multiple || element.matches('[onchange],[oninput]') || element.form?.querySelector('input[type=password i]')) return;
    const options = Array.from(element.options).slice(0, 100).flatMap((option, index) =>
      isDisabled(option) || option.matches(':disabled') || option.closest('[hidden]') || !option.label ||
        sensitive.test(option.label) ? [] : [{ index, label: compact(option.label).slice(0, 80) }]).slice(0, 20);
    if (!options.length) return;
    return { ...scope, role: 'select' as const, label, element, options,
      original: JSON.stringify([element.selectedIndex, element.value, options.map(o => [o, element.options[o.index]?.value])]) };
  }
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) ||
      !['text', 'search', 'textarea', 'email', 'date'].includes(element.type) ||
      element.matches('[inputmode=numeric],[oninput],[onchange]') ||
      sensitive.test(nameOf(element.labels?.[0])) ||
      !['', 'off', 'on', 'name', 'email', 'given-name', 'family-name'].includes(element.autocomplete) ||
      element.form?.querySelector('input[type=password i],input[autocomplete=one-time-code i]')) return;
  return { ...scope, role: 'textbox' as const, label, element, original: element.value, search: searchForm(element) };
}

export type Target = NonNullable<ReturnType<typeof inspectTarget>>;

// Walk text nodes rather than serializing HTML or reading form values into context.
let revision = 0;
export function readContext(handles: Map<string, Target>, { mode = 'viewport', offset = 0 }:
  Extract<PageAction, { tool: 'read' }> = { tool: 'read' }) {
  const prefix = (++revision).toString(36);
  const controls = ['viewport','interactive','forms'].includes(mode);
  const prose = mode !== 'interactive' && mode !== 'forms';
  const anywhere = mode === 'article' || mode === 'full';
  const blocks: string[] = [];
  let size = 0;
  let optionBudget = 40;
  const elements: { id: string; role: Target['role']; label: string; searchFor?: string }[] = [];
  const uploads: string[] = [];
  const occupiedUploads: string[] = [];
  const readOnly: { role: string; label: string }[] = [];
  const links: { label: string; url: string }[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: node => node instanceof Element && node.matches(excluded)
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let i = 0; i < 15000; i++) {
    const node = walker.nextNode();
    if (!node) break;
    if (controls && node instanceof HTMLInputElement && node.type === 'file') {
      const label = compact(nameOf(node.labels?.[0]) || node.ariaLabel || 'File upload');
      if (uploads.length + occupiedUploads.length < 10 && visible(node) && !node.disabled && !sensitive.test(label)) {
        (node.files?.length ? occupiedUploads : uploads).push(label.slice(0,120));
      }
    } else if (controls && mode !== 'forms' && node instanceof HTMLAnchorElement && links.length < 12 && visible(node)) {
      const label = nameOf(node).slice(0,120);
      if (label && !sensitive.test(label) && /^https?:$/.test(node.protocol) && !node.username && !node.password &&
          !node.search && !node.hash && node.href.length <= 250 && !sensitive.test(node.pathname) &&
          /^\/[a-zA-Z/-]*$/.test(node.pathname)) {
        links.push({ label, url: node.href });
      }
    } else if (controls && node instanceof Element && handles.size < 40) {
      const target = inspectTarget(node);
      if (!target) {
        if (mode === 'interactive' && readOnly.length < 20) {
          const widget = describeWidget(node);
          if (widget) readOnly.push(widget);
        }
        continue;
      }
      if (mode === 'forms' && target.role === 'button') continue;
      if (target.role === 'select') {
        if (!optionBudget) continue;
        target.options = target.options.slice(0, optionBudget);
        optionBudget -= target.options.length;
      }
      const id = `${prefix}.${handles.size + 1}`;
      handles.set(id, target);
      elements.push({ id, role: target.role, label: target.label,
        ...(target.role === 'button' && target.option && { option: true }),
        ...(target.role === 'textbox' && target.element.matches('[role=combobox],[aria-autocomplete]') && { combo: true }),
        ...(target.role !== 'button' && { filled: !!target.element.value }),
        ...(target.role === 'textbox' && target.search && { search: true }),
        ...(target.role === 'select' && { options: target.options }),
        ...(target.role === 'textbox' && target.element.type === 'date' && { format: 'YYYY-MM-DD' }) });
      // A native submitter is only an alias for its validated GET search field.
      // Never put the submitter itself in the unrestricted click handle map.
      if (mode !== 'forms' && target.role === 'textbox' && target.original.trim() && target.search?.button && visible(target.search.button)) {
        elements.push({ id: `${id}:submit`, role: 'button', label: 'Search', searchFor: id });
      }
    } else if (prose && node instanceof Text && size < (anywhere ? 200_000 : offset + 3001) && node.parentElement &&
               !node.parentElement.closest('input,textarea,button,label,select,svg')) {
      if (mode === 'article' && node.parentElement.closest('nav,aside,footer,[role=navigation]')) continue;
      const part = compact(node.data.slice(0, 200_000 - size));
      if (part && !sensitive.test(part) && visible(node.parentElement, anywhere)) {
        blocks.push(part);
        size += part.length + 1;
      }
    }
  }
  const source = mode === 'article' ? articleText(blocks) : blocks.join(' ');
  const text = source.slice(offset, offset + 3000);
  return { text, elements, ...(source.length > offset + 3000 && { nextOffset: offset + 3000 }),
    ...(uploads.length && { uploads }), ...(links.length && { links }), ...(readOnly.length && { readOnly }),
    ...(occupiedUploads.length && { occupiedUploads }),
    ...(!text && !elements.length && !uploads.length && !occupiedUploads.length && !links.length && !readOnly.length &&
      { limited: 'No readable content in this filtered viewport. Retry after loading or scroll. Frames and custom widgets may be inaccessible.' }) };
}
