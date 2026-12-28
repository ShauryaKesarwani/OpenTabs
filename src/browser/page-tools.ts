import { describeTarget, pageAction } from '../protocol/page-tools.ts';
import { inspectTarget, readContext, type Target } from './page-context.ts';

export function createPageTools() {
  const handles = new Map<string, Target>();
  let typedSearch: { field: HTMLInputElement | HTMLTextAreaElement; query: string } | undefined;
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
    observer.disconnect();
    handles.clear();
    window.removeEventListener('pagehide', invalidate);
    window.removeEventListener('popstate', invalidate);
    window.removeEventListener('hashchange', invalidate);
  }

  return async (request: unknown): Promise<unknown> => {
    const action = pageAction.safeParse(request).data ?? describeTarget.safeParse(request).data;
    if (!action) return { error: 'Invalid page request.' };
    try {
      if (action.tool === 'read') {
        invalidate();
        url = location.href;
        const snapshot = readContext(handles, action);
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
        return { stale: true, error: 'Target unavailable or changed. Read the page again.' };
      }
      if (action.tool === 'describe') return { label: current.label,
        ...(current.role === 'textbox' && current.search && current.original.trim() &&
          typedSearch?.field === current.element && typedSearch.query === current.original && {
          search: current.search.destination, query: current.original,
        }),
        ...(previous.role === 'select' && { options: previous.options }) };

      invalidate();
      if (action.tool === 'search' && current.role === 'textbox' && previous.role === 'textbox') {
        const search = current.search;
        if (!search || typedSearch?.field !== current.element || typedSearch.query !== current.original ||
            !current.original.trim() || search.destination !== previous.search?.destination ||
            search.button !== previous.search.button) return { error: 'Search changed.' };
        typedSearch = undefined;
        HTMLFormElement.prototype.requestSubmit.call(search.form, search.button);
        return { dispatched: true };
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
        field.value = action.text;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        if (field.type === 'date') field.dispatchEvent(new Event('change', { bubbles: true }));
        typedSearch = current.search && field.isConnected && field.value === action.text
          ? { field, query: action.text } : undefined;
        return field.isConnected && location.href === url && field.value === action.text
          ? { verified: true, ...(current.search && { searchReady: true }) }
          : { error: 'Could not verify the edit. Read the page again.' };
      }
      return { error: 'Wrong action for this target.' };
    } catch {
      invalidate();
      return { error: 'Could not verify the page operation. Read the page again.' };
    }
  };
}
