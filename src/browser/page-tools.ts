import { describeTarget, pageAction } from '../protocol/page-tools.ts';
import { inspectTarget, readContext, type Target } from './page-context.ts';

export function createPageTools() {
  const handles = new Map<string, Target>();
  let url = '';
  const observer = new MutationObserver(invalidate);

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
        const snapshot = readContext(handles);
        observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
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
      if (url !== location.href || observer.takeRecords().length) invalidate();
      const previous = handles.get(action.id);
      const current = previous?.element.isConnected && inspectTarget(previous.element);
      if (!previous || !current || current.label !== previous.label || current.role !== previous.role ||
          current.original !== previous.original) {
        invalidate();
        return { error: 'Target unavailable or changed. Read the page again.' };
      }
      if (action.tool === 'describe') return { label: current.label };

      invalidate();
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
        field.value = action.text;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        return field.isConnected && location.href === url && field.value === action.text
          ? { verified: true } : { error: 'Could not verify the edit. Read the page again.' };
      }
      return { error: 'Wrong action for this target.' };
    } catch {
      invalidate();
      return { error: 'Could not verify the page operation. Read the page again.' };
    }
  };
}
