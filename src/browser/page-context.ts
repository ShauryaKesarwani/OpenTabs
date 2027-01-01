import { computeAccessibleName, getRole, isDisabled } from 'dom-accessibility-api';
import { labelRisk, type Risk } from '../agent/policy.ts';
import type { PageAction } from '../protocol/page-tools.ts';
import { hitTest, valueOf, type Textbox } from './input.ts';
import { fadedControl, mainPlayer, mediaState } from './media.ts';
import { uploadLabel } from './upload-field.ts';

const excluded = [
  'opentabs-assistant', 'script', 'style', 'noscript', 'template', 'iframe', 'object',
  'option', 'datalist', '[hidden]', '[inert]', '[aria-hidden="true" i]', '[data-private]', '[data-sensitive]',
].join(',');
const editable = '[contenteditable=""],[contenteditable="true" i],[contenteditable="plaintext-only" i]';
const interactive = `a[href],button,summary,input,select,textarea,video,${editable},[onclick],` +
  ['button','link','option','tab','menuitem','menuitemradio','menuitemcheckbox','checkbox','radio','switch','combobox','treeitem']
    .map(role => `[role=${role}]`).join(',');
const details = { light: { controls: 40, text: 1500 }, balanced: { controls: 80, text: 3000 }, full: { controls: 160, text: 8000 } };
type Reading = Omit<Extract<PageAction, { tool: 'read' }>, 'tool'> & { detail?: keyof typeof details };

const sensitive = /password|passcode|passkey|passwd|pwd|secret|token|credential|api.?key|otp|one.?time|verification|security.?code|captcha|credit|debit|card|payment|bank|iban|cvv|cvc|cc-|ssn|social.?security|authenticat|log.?in|sign.?in|user.?name|recovery (?:code|key|phrase)|private.?key|\bpin\b/i;
// Buttons and links only name a destination. Hide sign-in and secret handling, not every movie "card".
const authentication = /password|passcode|passkey|secret|api.?key|\botp\b|one.?time code|captcha|\blog.?(?:in|out)\b|\bsign.?(?:in|out)\b|authenticat/i;
const searchLike = /\b(?:search|find|where|from|to|city|destination|origin|location|depart\w*|return|date|airport|filter)\b/i;
const challenge = /unusual traffic from your|not a robot|verify (?:that )?you(?:'|’)?(?: a)?re (?:a )?human|checking (?:if the site connection|your browser)|complete the security check|press & hold/i;

function compact(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

// "near" also covers the next screen, so most tasks need no scrolling to find a control.
export function visible(element: Element, area: 'viewport' | 'near' | 'page' = 'viewport') {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const margin = area === 'near' ? innerHeight : 0;
  if (area !== 'page' && (rect.bottom <= -margin / 4 || rect.top >= innerHeight + margin ||
      rect.right <= 0 || rect.left >= innerWidth)) return false;
  return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

function* walk(root: Node): Generator<Element | Text> {
  for (let node = root.firstChild; node; node = node.nextSibling) {
    if (node instanceof Text) yield node;
    else if (node instanceof Element && !node.matches(excluded)) {
      yield node;
      if (node.shadowRoot) yield* walk(node.shadowRoot);
      yield* walk(node);
    }
  }
}

function labelOf(element: HTMLElement, field?: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
  const labelled = element.hasAttribute('aria-labelledby') ? computeAccessibleName(element) : '';
  if (field) {
    const label = field.labels?.[0];
    // A wrapping select label's innerText includes its options. The accessible name excludes them.
    const native = label && !label.matches(excluded) && !(field instanceof HTMLSelectElement) ? label.innerText : '';
    return compact(labelled || element.ariaLabel || native ||
      (field.labels?.length ? computeAccessibleName(field) : '') || element.getAttribute('placeholder') || element.title ||
      (getRole(element) === 'searchbox' ? 'Search' : '') || field.name);
  }
  // An editor's own text is its value, so it can never serve as the label.
  if (element.matches(editable)) {
    return compact(labelled || element.ariaLabel || element.getAttribute('placeholder') || element.getAttribute('data-placeholder') ||
      element.getAttribute('aria-placeholder') || element.title || 'Text editor');
  }
  // Calendar cells show a bare number and keep the full date on the cell or an inner node.
  const cell = /^\d{1,2}\b/.test(element.innerText.trim()) ? element.closest<HTMLElement>('[role=gridcell],td') : undefined;
  const day = cell && (cell.ariaLabel || cell.querySelector('[aria-label]')?.ariaLabel || cell.dataset.iso || cell.dataset.date);
  return compact(labelled || element.ariaLabel || day || element.innerText || element.querySelector('img[alt]')?.getAttribute('alt') ||
    element.title || element.getAttribute('placeholder') || element.getAttribute('data-placeholder') || computeAccessibleName(element));
}

const isPointer = (element: Element) => getComputedStyle(element).cursor === 'pointer';

export type Target = {
  element: HTMLElement; point: HTMLElement; label: string; group?: string; risk: Risk; original: string;
  role: 'button' | 'link' | 'textbox' | 'select' | 'checkbox';
  submitRisk?: Risk; search?: boolean; option?: boolean; combo?: boolean; href?: string; blank?: boolean;
  options?: { index: number; label: string }[];
};

export function inspectTarget(element: Element, area: 'viewport' | 'near' | 'page' = 'page'): Target | undefined {
  if (!(element instanceof HTMLElement)) return;
  if (element instanceof HTMLVideoElement) {
    if (element !== mainPlayer() || element.closest(excluded) || !visible(element, area) || getComputedStyle(element).pointerEvents === 'none') return;
    const label = compact(element.ariaLabel || element.title || 'Video player').slice(0, 160);
    return { element, point: element, label, role: 'button', risk: labelRisk(label), original: '' };
  }
  if (!element.matches(interactive) && !(isPointer(element) && element.parentElement && !isPointer(element.parentElement))) return;
  const toggle = element instanceof HTMLInputElement && /^(?:checkbox|radio)$/.test(element.type);
  const inputButton = element instanceof HTMLInputElement && /^(?:button|submit|reset|image)$/.test(element.type);
  const field = !toggle && !inputButton && (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement) ? element : undefined;
  // Styled toggles hide the input and draw their label instead.
  const point = toggle && !visible(element, area) ? element.labels?.[0] ?? element : element;
  if (element.closest(`${excluded},:disabled,[aria-disabled="true" i]`) ||
      !(visible(point, area) || (element.matches('button,a[href],[role=button]') && fadedControl(element))) ||
      getComputedStyle(point).pointerEvents === 'none') return;
  const label = labelOf(element, field ?? (toggle ? element : undefined)) || (inputButton ? element.value : '');
  if (!label) return;
  const form = element.closest('form');
  const privateForm = !!form?.querySelector('input[type=password i],input[autocomplete=one-time-code i],input[autocomplete^="cc-" i]');
  // Keep the fact label intact, with an independent scope for repeated labels.
  const legend = (field || toggle) && element.closest('fieldset')?.querySelector<HTMLElement>(':scope > legend');
  const group = legend && !legend.closest(excluded) && !legend.querySelector('[data-private],[data-sensitive]') &&
    visible(legend, 'page') ? compact(legend.innerText) : '';
  const scope = { element, point, label: label.slice(0, 160), ...(group && !sensitive.test(group) && { group: group.slice(0, 100) }) };

  if (element instanceof HTMLSelectElement) {
    if (element.multiple || privateForm || sensitive.test(label)) return;
    const options = Array.from(element.options).slice(0, 100).flatMap((option, index) =>
      isDisabled(option) || option.matches(':disabled') || option.closest('[hidden]') || !option.label ||
        sensitive.test(option.label) ? [] : [{ index, label: compact(option.label).slice(0, 80) }]).slice(0, 30);
    if (!options.length) return;
    return { ...scope, role: 'select', risk: 'none', options,
      original: JSON.stringify([element.selectedIndex, element.value, options.map(o => [o, element.options[o.index]?.value])]) };
  }

  const rich = element.matches(editable);
  if (rich || (field && !('readOnly' in field && field.readOnly))) {
    const metadata = ['id','name','type','autocomplete','placeholder','aria-label','title','data-testid']
      .map(key => element.getAttribute(key)).join(' ');
    if (label.length > 160 || sensitive.test(`${label} ${metadata}`) || privateForm) return;
    if (field && (!['text','search','textarea','email','date','number'].includes(field.type) ||
        !['', 'off', 'on', 'name', 'email', 'given-name', 'family-name'].includes(field.autocomplete))) return;
    const combo = element.matches('[role=combobox],[aria-autocomplete]');
    const local = !form || (form.method === 'get' && URL.canParse(form.action) && new URL(form.action).origin === location.origin);
    const search = field?.type === 'search' || getRole(element) === 'searchbox' || !!form?.matches('[role=search]') ||
      /^(?:q|query|search|keywords?|term)$/i.test(field?.name ?? '') || /\bsearch\b/i.test(`${label} ${element.getAttribute('placeholder') ?? ''}`);
    // Enter can send a chat message or post a form. Only lookups run without a review.
    const lookup = local && (search || (!rich && !(field instanceof HTMLTextAreaElement) && (combo || searchLike.test(label) || !!form)));
    return { ...scope, role: 'textbox', risk: 'none', submitRisk: lookup ? 'none' : 'commit',
      original: valueOf(element), search, combo };
  }

  if (authentication.test(label) || (field && sensitive.test(label))) return;
  if (toggle) return { ...scope, role: 'checkbox', risk: labelRisk(label), original: String(element.checked) };
  // Unlabelled containers with a pointer cursor often wrap a whole page section.
  if (!element.matches(interactive) && label.length > 160) return;
  const link = element instanceof HTMLAnchorElement && /^https?:$/.test(element.protocol) && !element.username && !element.password;
  if (element instanceof HTMLAnchorElement && !link && !element.matches('[role]') && !/^javascript:/.test(element.protocol)) return;
  const submits = !link && !!form && form.method !== 'get' &&
    ((element instanceof HTMLButtonElement && element.type === 'submit') || (inputButton && /submit|image/.test(element.type)));
  const path = link ? element.href.split('#')[0] : '';
  return { ...scope, role: link ? 'link' : 'button', original: '',
    risk: privateForm && submits ? 'commit' : labelRisk(label, { link: link && path !== location.href.split('#')[0], submits }),
    ...(element.matches('[role=option]') && { option: true }),
    ...(link && { href: element.href, blank: !!element.target && !/^_(?:self|top|parent)$/i.test(element.target) }) };
}

export function hasPaymentForm() {
  return !!document.querySelector('input[autocomplete^="cc-" i],input[name*="cardnumber" i],input[name*="cvv" i],iframe[src*="checkout" i],iframe[name*="card" i]');
}

// Spinners without a value. Players and upload meters report theirs and may never finish.
export function loading() {
  return [...document.querySelectorAll('[role=progressbar]:not([aria-valuenow]),[aria-busy="true" i]')]
    .some(e => !e.closest('opentabs-assistant') && visible(e));
}

export function covered(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
  if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
  const hit = hitTest(x, y);
  if (!hit || hit.closest('opentabs-assistant') || element.contains(hit) || hit.contains(element)) return false;
  const dialog = hit.closest('[aria-modal="true" i],dialog[open]');
  if (dialog && !dialog.contains(element)) return true;
  // Siblings in the same small wrapper, such as a floating label, pass clicks on.
  const parent = element.parentElement;
  return !parent || parent === document.body || !parent.contains(hit);
}

// Positions use the same 0 to 1000 scale as click_at.
function place(element: Element) {
  const { left, top, width, height } = element.getBoundingClientRect();
  return [left / innerWidth, top / innerHeight, width / innerWidth, height / innerHeight].map(n => Math.round(n * 1000)).join(',');
}
const hex = (color: string) => {
  const [r, g, b, alpha = '1'] = color.match(/[\d.]+/g) ?? [];
  return b === undefined || Number(alpha) < .1 ? undefined : `#${[r, g, b].map(n => Math.round(Number(n)).toString(16).padStart(2, '0')).join('')}`;
};
function appearance(element: Element) {
  const style = getComputedStyle(element);
  const background = hex(style.backgroundColor);
  return { at: place(element), color: hex(style.color), ...(background && { background }),
    font: `${Math.round(parseFloat(style.fontSize))}px${Number(style.fontWeight) >= 600 ? ' bold' : ''}` };
}

type PageRead = { text: string; elements: Listed[] } & Record<string, unknown>;
type Listed = { id: string; role: Target['role']; label: string } & Record<string, unknown>;

// Answer one narrow need without sending the page: passages around the words, and matching controls.
function findOnPage(handles: Map<string, Target>, idOf: (element: Element) => string, edited: WeakSet<Element>, query: string): PageRead {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const score = (text: string) => { const low = text.toLowerCase(); return words.filter(word => low.includes(word)).length; };
  const { elements } = readContext(handles, idOf, edited, { level: 'controls', detail: 'full' });
  const passages: { text: string; score: number }[] = [];
  let block = '';
  const flush = () => { if (score(block)) passages.push({ text: block.slice(0, 300), score: score(block) }); block = ''; };
  let visits = 0;
  for (const node of walk(document.body)) {
    if (++visits > 25000) break;
    if (!(node instanceof Text)) { if (/^(?:block|flex|grid|list-item|table-row)$/.test(getComputedStyle(node).display)) flush(); continue; }
    const part = compact(node.data);
    if (!part || sensitive.test(part) || !node.parentElement || !visible(node.parentElement, 'page')) continue;
    block = `${block} ${part}`.trim();
    if (block.length > 300) flush();
  }
  flush();
  const best = Math.max(0, ...passages.map(p => p.score));
  const text = passages.filter(p => p.score === best || p.score >= 2).sort((a, b) => b.score - a.score).slice(0, 8).map(p => p.text).join(' … ');
  const matching = elements.filter(e => score(e.label)).sort((a, b) => score(b.label) - score(a.label)).slice(0, 15);
  const listed = new Set(matching.map(e => e.id));
  for (const id of handles.keys()) if (!listed.has(id)) handles.delete(id);
  return { title: document.title.slice(0, 120), path: location.pathname.slice(0, 160), query, text, elements: matching,
    ...(!text && !matching.length && { limited: 'Nothing on this page mentions that.' }) };
}

// Element-bound IDs stay valid across reads, so a planned sequence survives a refresh.
export function readContext(handles: Map<string, Target>, idOf: (element: Element) => string,
  edited: WeakSet<Element>, { level, offset = 0, detail = 'balanced', query }: Reading = {}): PageRead {
  if (query) return findOnPage(handles, idOf, edited, query);
  // Asking for the controls or layout means the observation was too small.
  const { controls: maxElements, text: textLimit } = details[level ? 'full' : detail];
  const controls = level !== 'text';
  const prose = level !== 'controls';
  const whole = level === 'text';
  const layout = level === 'layout';
  const main = whole ? document.querySelector('main,[role=main],article') : undefined;
  const focusMain = !!main && (main as HTMLElement).innerText.length > 600;
  const modal = [...document.querySelectorAll('[aria-modal="true" i],dialog[open]')].some(e => visible(e));
  const area = whole || level === 'controls' ? 'page' : modal || layout ? 'viewport' : 'near';
  const surfaces: Record<string, unknown>[] = [];
  let frame: string | undefined;
  const blocks: string[] = [];
  let size = 0;
  let optionBudget = 60;
  const shown: Listed[] = [];
  const later: Listed[] = [];
  const hidden: Listed[] = [];
  const links = new Set<string>();
  const uploads: string[] = [];
  const occupiedUploads: string[] = [];
  let parent: Element | undefined;
  let lastLabel = '';
  let skipped = 0;
  let visits = 0;
  for (const node of walk(document.body)) {
    if (++visits > 25000) break;
    if (node instanceof Text) {
      if (!prose || size >= (whole ? 200_000 : offset + textLimit + 1) || !node.parentElement) continue;
      const holder = node.parentElement;
      // Listed controls already carry this text.
      if (holder.closest(`input,textarea,button,label,select,svg,${editable}`) || (!level && parent?.contains(holder))) continue;
      if (whole && focusMain && holder.closest('nav,aside,footer,[role=navigation]')) continue;
      const part = compact(node.data.slice(0, 200_000 - size));
      if (part && !sensitive.test(part) && visible(holder, area)) {
        blocks.push(part);
        size += part.length + 1;
        if (layout && surfaces.length < 60) surfaces.push({ kind: 'text', label: part.slice(0, 100), ...appearance(holder) });
      }
      continue;
    }
    if (!controls) continue;
    if (node.matches('canvas,img,video,svg') && layout && surfaces.length < 60 && node.getBoundingClientRect().width > 40 && visible(node)) {
      surfaces.push({ kind: node.tagName.toLowerCase(), label: compact(node.getAttribute('alt') || node.ariaLabel || '').slice(0, 100), at: place(node) });
    }
    if (node instanceof HTMLInputElement && node.type === 'file') {
      const label = uploadLabel(node);
      if (label && uploads.length + occupiedUploads.length < 10 && visible(node, area) && !node.disabled && !sensitive.test(label)) {
        (node.files?.length ? occupiedUploads : uploads).push(label);
      }
      continue;
    }
    if (parent?.contains(node) && !node.matches(interactive)) continue;
    const target = inspectTarget(node, area);
    if (!target) continue;
    // A cell and the button that fills it are one control.
    if (parent?.contains(node) && lastLabel === target.label) continue;
    parent = node;
    lastLabel = target.label;
    // Image and title links to the same place count once.
    if (target.href && links.has(target.href)) continue;
    if (target.href) links.add(target.href);
    if (shown.length + later.length + hidden.length >= maxElements * 2) { skipped++; continue; }
    const id = idOf(node);
    if (target.options) {
      target.options = target.options.slice(0, Math.max(1, optionBudget));
      optionBudget -= target.options.length;
    }
    handles.set(id, target);
    const url = target.href && new URL(target.href);
    const { element } = target;
    // Report values only where the task needs them: route/search fields and this task's own edits.
    const reveal = target.role === 'textbox' && (edited.has(element) || target.search || searchLike.test(target.label));
    const item: Listed = { id, role: target.role, label: target.label,
      ...(target.group && { group: target.group }),
      ...(url && url.origin !== location.origin && { url: `${url.origin}${url.pathname}`.slice(0, 120) }),
      ...(target.option && { option: true }), ...(target.combo && { combo: true }), ...(target.search && { search: true }),
      ...(target.role === 'textbox' && { filled: !!target.original, ...(reveal && target.original && { value: target.original.slice(0, 80) }) }),
      ...(element instanceof HTMLSelectElement && { options: target.options, selected: element.selectedIndex }),
      ...(target.role === 'checkbox' && { checked: target.original === 'true' }),
      ...(element instanceof HTMLInputElement && element.type === 'date' && { format: 'YYYY-MM-DD' }),
      ...(element.ariaExpanded === 'true' && { expanded: true }), ...(element.ariaSelected === 'true' && { selected: true }),
      ...(target.risk === 'commit' && { needsApproval: true }), ...(layout && appearance(target.point)) };
    const blocked = covered(target.point);
    if (blocked) item.covered = true;
    (blocked ? hidden : visible(target.point) ? shown : later).push(item);
  }
  // Controls behind a popup matter only once it closes, so mention a few.
  const elements = [...shown, ...later, ...hidden.slice(0, 10)].slice(0, maxElements);
  const listed = new Set(elements.map(e => e.id));
  for (const id of handles.keys()) if (!listed.has(id)) handles.delete(id);
  const omitted = skipped + shown.length + later.length + hidden.length - elements.length;
  const source = blocks.join(' ');
  for (const element of document.querySelectorAll('iframe')) {
    const rect = element.getBoundingClientRect();
    if (rect.width * rect.height < innerWidth * innerHeight / 5 || !visible(element) || !/^https?:/.test(element.src)) continue;
    const { origin, pathname } = new URL(element.src);
    frame ??= `${origin}${pathname}`.slice(0, 160);
  }
  const media = mediaState();
  const canvas = !layout && [...document.querySelectorAll('canvas')].some(e => visible(e) && e.clientWidth * e.clientHeight > innerWidth * innerHeight / 12);
  const limit = whole ? 4000 : textLimit;
  const text = source.slice(offset, offset + limit);
  const captcha = challenge.test(text) || location.pathname.startsWith('/sorry/') ||
    [...document.querySelectorAll('iframe[src*="recaptcha/api2/bframe"],iframe[src*="recaptcha/enterprise/bframe"],iframe[src*="hcaptcha.com"],iframe[src*="challenges.cloudflare.com"]')]
      .some(frame => visible(frame) && frame.getBoundingClientRect().height > 150);
  return { title: document.title.slice(0, 120), path: location.pathname.slice(0, 160), text, elements,
    ...(modal && { modal: true }), ...(captcha && { captcha: true }), ...(loading() && { loading: true }), ...(omitted > 0 && { omittedControls: omitted }),
    ...(source.length > offset + limit && { nextOffset: offset + limit }),
    ...(scrollY + innerHeight * 2 < document.documentElement.scrollHeight && !whole && { moreBelow: true }),
    ...(media && { media }), ...(canvas && { canvas: true }), ...(frame && { frame }), ...(layout && { layout: surfaces, viewport: `${innerWidth}x${innerHeight}` }),
    ...(uploads.length && { uploads }), ...(occupiedUploads.length && { occupiedUploads }),
    ...(!text && !elements.length && !canvas && !frame && !uploads.length && !occupiedUploads.length &&
      { limited: 'Nothing readable yet. The page may still be loading, or uses frames or canvas.' }) };
}
