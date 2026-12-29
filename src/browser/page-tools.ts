import { describeTarget, pageAction } from '../protocol/page-tools.ts';
import { inspectTarget, readContext, type Target } from './page-context.ts';
import { pressControl } from './keyboard.ts';
import { dispatchSearch } from './search-form.ts';

function waitForOptions(field: HTMLElement) {
  const ready = () => {
    const list = document.getElementById(field.getAttribute('aria-controls') ?? '') ?? document;
    return [...list.querySelectorAll('[role=option]')].some(element => element.getClientRects().length);
  };
  if (ready()) return;
  return new Promise<void>(resolve => {
    const finish = () => { observer.disconnect(); clearTimeout(timer); resolve(); };
    const observer = new MutationObserver(() => { if (ready()) finish(); });
    const timer = setTimeout(finish, 900);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden','aria-expanded'] });
  });
}

export function createPageTools(preview?: (target: HTMLElement, tool: string) => void) {
  const handles = new Map<string, Target>();
  type Textbox = Extract<Target, { role: 'textbox' }>;
  let typedSearch: { target: Textbox; query: string; url: string } | undefined;
  let reviewedSearch: string | undefined;
  let owner: string | undefined;

  // Controlled widgets sometimes remount their input during the input event.
  // Recover only the query provenance, never an old handle or approval.
  function reconcileSearch() {
    if (!typedSearch) return;
    const { target, query, url } = typedSearch;
    if (location.href !== url || !target.form?.isConnected) {
      typedSearch = undefined;
      return;
    }
    if (target.element.isConnected) {
      if (target.element.value !== query) typedSearch = undefined;
      return;
    }
    const replacement = target.form.elements.namedItem(target.element.name);
    const fresh = replacement instanceof Element && inspectTarget(replacement);
    if (fresh && fresh.role === 'textbox' && fresh.search && fresh.original === query &&
        fresh.form === target.form && fresh.parent === target.parent && fresh.label === target.label &&
        fresh.signature === target.signature && fresh.search.button === target.search?.button) {
      typedSearch.target = fresh;
    } else typedSearch = undefined;
  }
  let url = '';
  function discardRemoved(records: MutationRecord[]) {
    for (const record of records) for (const removed of record.removedNodes) {
      for (const [id, target] of handles) {
        if (removed.contains(target.element)) handles.delete(id);
      }
    }
  }
  const observer = new MutationObserver(discardRemoved);

  function invalidate() {
    reviewedSearch = undefined;
    observer.disconnect();
    handles.clear();
    window.removeEventListener('pagehide', invalidate);
    window.removeEventListener('popstate', invalidate);
    window.removeEventListener('hashchange', invalidate);
  }

  return async (request: unknown, taskId?: string): Promise<unknown> => {
    const action = pageAction.safeParse(request).data ?? describeTarget.safeParse(request).data;
    if (!action) return { error: 'Invalid page request.' };
    if (taskId !== owner) {
      invalidate();
      typedSearch = undefined;
      owner = taskId;
    }
    try {
      if (action.tool === 'read') {
        invalidate();
        url = location.href;
        reconcileSearch();
        const snapshot = readContext(handles, action);
        if (typedSearch) {
          const field = snapshot.elements.find(item => handles.get(item.id)?.element === typedSearch?.target.element);
          if (field && 'search' in field && field.search) Object.assign(field, { searchReady: true });
        }
        observer.observe(document, { subtree: true, childList: true });
        window.addEventListener('pagehide', invalidate);
        window.addEventListener('popstate', invalidate);
        window.addEventListener('hashchange', invalidate);
        return snapshot;
      }
      if (action.tool === 'scroll') {
        invalidate();
        const before = scrollY;
        window.scrollBy({ top: innerHeight * (action.direction === 'down' ? .8 : -.8), behavior: 'instant' });
        return { scrolled: scrollY !== before };
      }

      // Check pending mutations synchronously, including changes since approval.
      if (url !== location.href) invalidate();
      discardRemoved(observer.takeRecords());
      const previous = handles.get(action.id);
      const current = previous?.element.isConnected && inspectTarget(previous.element);
      if (!previous || !current || current.label !== previous.label || current.role !== previous.role ||
          current.original !== previous.original || current.form !== previous.form ||
          current.parent !== previous.parent || current.signature !== previous.signature) {
        invalidate();
        const reason = !previous ? 'expired-id' : !previous.element.isConnected ? 'removed' : !current ? 'eligibility'
          : current.original !== previous.original ? 'value' : current.form !== previous.form ? 'form' : 'identity';
        return { stale: true, reason, error: 'Target unavailable or changed. Read the page again.' };
      }
      if (current.role === 'textbox' && previous.role === 'textbox' &&
          (current.search?.destination !== previous.search?.destination || current.search?.button !== previous.search?.button)) {
        invalidate();
        return { stale: true, reason: 'search', error: 'Search changed.' };
      }
      if (action.tool === 'describe' && current.role === 'textbox' && current.search &&
          action.expectedText && current.original === action.expectedText) {
        typedSearch = { target: current, query: action.expectedText, url };
        return { label: current.label, matchesSearch: true };
      }
      if (action.tool === 'describe' && action.preview) {
        if (action.preview === 'search' && action.reviewSearch) reviewedSearch = action.id;
        const button = action.preview === 'search' && current.role === 'textbox' && current.search?.button;
        preview?.(button || current.element, action.preview);
      }
      if (action.tool === 'describe') return { label: current.label,
        ...(current.role === 'button' && current.option && { option: true }),
        ...(current.role === 'textbox' && current.element.type === 'date' && { format: 'YYYY-MM-DD' }),
        ...(current.role === 'textbox' && current.search && { searchBox: true, filled: !!current.original,
          currentResults: location.pathname === new URL(current.search.destination).pathname &&
            new URL(location.href).searchParams.get(current.element.name) === current.original }),
        ...(current.role === 'textbox' && current.search && current.original.trim() &&
          (action.reviewSearch || (typedSearch?.target.element === current.element && typedSearch.query === current.original)) && {
          search: current.search.destination, query: current.original,
          verifiedQuery: typedSearch?.target.element === current.element && typedSearch.query === current.original,
        }),
        ...(previous.role === 'select' && { options: previous.options }) };

      const reviewed = reviewedSearch === action.id;
      invalidate();
      if (action.tool === 'press') return pressControl(current, action.key);
      if (action.tool === 'search' && current.role === 'textbox' && previous.role === 'textbox') {
        const search = current.search;
        if (!search || (!reviewed && (typedSearch?.target.element !== current.element || typedSearch.query !== current.original)) ||
            !current.original.trim() || search.destination !== previous.search?.destination ||
            search.button !== previous.search.button) return { stale: true, reason: 'search', error: 'Search changed.' };
        typedSearch = undefined;
        return dispatchSearch(search);
      }
      if (action.tool === 'select' && current.role === 'select' && previous.role === 'select') {
        const option = previous.options.find(item => item.index === action.index);
        if (!option || !current.options.some(item => item.index === action.index && item.label === option.label)) {
          return { error: 'Option changed. Read the page again.' };
        }
        const field = current.element;
        field.selectedIndex = action.index;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
        return field.isConnected && field.selectedIndex === action.index && location.href === url
          ? { verified: true } : { error: 'Could not verify selection.' };
      }
      if (action.tool === 'click' && current.role === 'textbox' && current.element.matches('[role=combobox],[aria-autocomplete]')) {
        current.element.focus({ preventScroll: true });
        const target = inspectTarget(current.element);
        if (!target || target.role !== 'textbox' || target.label !== current.label || target.form !== current.form ||
            target.original !== current.original || target.parent !== current.parent || location.href !== url) {
          return { stale: true, reason: 'identity', error: 'Field changed on focus.' };
        }
        current.element.click();
        return { dispatched: true, focused: document.activeElement === current.element };
      }
      if (action.tool === 'click' && current.role === 'button') {
        current.element.click();
        return { dispatched: true };
      }
      if (action.tool === 'type' && current.role === 'textbox') {
        const field = current.element;
        if ((field.maxLength >= 0 && action.text.length > field.maxLength) ||
            (field instanceof HTMLInputElement && /[\r\n]/.test(action.text))) {
          return { error: 'Text does not fit this field.' };
        }
        if (field.type === 'date') {
          const probe = document.createElement('input');
          probe.type = 'date';
          probe.value = action.text;
          if (!probe.value) return { error: 'Use a valid YYYY-MM-DD date.' };
        }
        const combo = !current.search && field.matches('[role=combobox],[aria-autocomplete],[aria-controls]');
        if (combo) {
          field.focus({ preventScroll: true });
          const focused = inspectTarget(field);
          if (!focused || focused.role !== 'textbox' || focused.label !== current.label ||
              focused.form !== current.form || field.value !== current.original || location.href !== url) {
            return { stale: true, reason: 'identity', error: 'Field changed on focus.' };
          }
        }
        // Use the native setter so controlled inputs see the change through their input handler.
        const prototype = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, action.text);
        field.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: action.text }));
        if (field.type === 'date') field.dispatchEvent(new Event('change', { bubbles: true }));
        if (combo) await waitForOptions(field);
        typedSearch = current.search ? { target: current, query: action.text, url } : undefined;
        reconcileSearch();
        return typedSearch || (field.isConnected && location.href === url && field.value === action.text)
          ? { verified: true, ...(combo && { combo: true }), ...(current.search && { searchReady: true }) }
          : { error: 'Could not verify the edit. Read the page again.' };
      }
      return { error: 'Wrong action for this target.' };
    } catch {
      invalidate();
      return { error: 'Could not verify the page operation. Read the page again.' };
    }
  };
}
