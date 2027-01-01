import { describePoint, describeTarget, observePage, pageAction, settlePage } from '../protocol/page-tools.ts';
import { parseChord, writtenText } from '../protocol/keys.ts';
import { clickPlayer, watchPlayback } from './media.ts';
import { clickElement, clickPoint, enterText, focused, focusOn, pressKey, pressKeys, pressOnPage, until, valueOf, type Textbox } from './input.ts';
import { pointAt, type Point } from './point.ts';
import { covered, hasPaymentForm, inspectTarget, loading, readContext, visible, type Target } from './page-context.ts';

const visibleOption = () => [...document.querySelectorAll('[role=option]')].some(e => e.getClientRects().length);

// Resolve once the page stops adding content, so the next read sees the outcome of the last action.
function quiet(ms = 220, limit = 2200) {
  return new Promise<void>(resolve => {
    const finish = () => { observer.disconnect(); clearTimeout(idle); clearTimeout(end); resolve(); };
    let idle = setTimeout(finish, ms);
    const observer = new MutationObserver(records => {
      if (records.every(r => r.target instanceof Element && r.target.closest('opentabs-assistant'))) return;
      clearTimeout(idle);
      idle = setTimeout(finish, ms);
    });
    const end = setTimeout(finish, limit);
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  });
}

// A closing dialog still looks open until its transition ends. Ignore endless animations.
async function animations(limit = 600) {
  const running = document.getAnimations().filter(animation => animation.playState === 'running' &&
    Number(animation.effect?.getComputedTiming().endTime) <= 1500);
  if (running.length) await Promise.race([Promise.allSettled(running.map(animation => animation.finished)),
    new Promise(resolve => setTimeout(resolve, limit))]);
}

function textbox(element: Element | null) {
  const target = element && inspectTarget(element);
  return target?.role === 'textbox' ? target : undefined;
}

function overlayField(launcher: HTMLElement, label: string) {
  if (visible(launcher) && !covered(launcher)) return;
  return [...document.querySelectorAll<HTMLElement>('input')].find(e => e !== launcher && visible(e) && !covered(e) &&
    textbox(e)?.label === label);
}

export function createPageTools(preview?: (target: { getBoundingClientRect(): DOMRect }, tool: string) => void) {
  const handles = new Map<string, Target>();
  // A per-document prefix stops an ID from one page matching another page's element.
  const prefix = Math.random().toString(36).slice(2, 5);
  const ids = new WeakMap<Element, string>();
  let edited = new WeakSet<Element>();
  let next = 0;
  let owner: string | undefined;
  let pointed: Point | undefined;
  let leaving = false;
  let submitted = false;
  const onLeave = () => { leaving = true; };
  // Listen only around an action: a permanent listener can keep a page out of the back/forward cache.
  function watchLeaving(on: boolean) {
    leaving = false;
    window.removeEventListener('beforeunload', onLeave);
    if (on) window.addEventListener('beforeunload', onLeave);
  }
  function idOf(element: Element) {
    const id = ids.get(element) ?? `${prefix}${++next}`;
    ids.set(element, id);
    return id;
  }

  async function type(target: Target, text: string, submit: boolean) {
    let field: Textbox = target.element;
    const input = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement ? field : undefined;
    if (input && ((input.maxLength >= 0 && text.length > input.maxLength) || (input instanceof HTMLInputElement && /[\r\n]/.test(text)))) {
      return { failed: 'Text does not fit this field.' };
    }
    if (input?.type === 'date') {
      const probe = document.createElement('input');
      probe.type = 'date';
      probe.value = text;
      if (!probe.value) return { failed: 'Use a valid YYYY-MM-DD date.' };
    }
    if (focused() !== field) {
      clickElement(field);
      if (!field.isConnected || focused() !== field) await until(() => !!textbox(focused()), 250);
      // Launcher fields open an overlay whose own input takes over. Never follow focus into an excluded field.
      const taken = focused();
      if (taken && taken !== field && taken !== document.body) {
        const replacement = textbox(taken);
        if (replacement) field = replacement.element;
        else if (field.isConnected) focusOn(field);
      }
    }
    if (!field.isConnected) return { failed: 'The field was replaced. Use the current field.' };
    enterText(field, text);
    // Widgets may move the text to another input or complete it inline ("Mumbai" → "Mumbai, Maharashtra").
    const wanted = text.trim().toLowerCase();
    const original = target.original;
    const holds = (element: Element | null) => {
      if (!element?.isConnected) return false;
      const value = valueOf(element).toLowerCase();
      // Date fields rewrite "2 January 2027" as "Sat, Jan 2".
      return value.includes(wanted) || (value !== original.toLowerCase() &&
        value.split(/[^\p{L}\d]+/u).some(part => part && wanted.split(/[^\p{L}\d]+/u).some(word => word.startsWith(part))));
    };
    const holder = () => holds(field) ? field : textbox(focused()) && holds(focused()) ? focused() as HTMLElement : undefined;
    const suggests = field.matches('[role=combobox],[aria-autocomplete],[aria-controls],[list]');
    await new Promise(resolve => setTimeout(resolve, 60));
    if (!submit && suggests) await until(visibleOption, 1500);
    let current = await until(() => !!holder(), 1200) ? holder() : undefined;
    // A date launcher may open its overlay after the text landed. Then the overlay's own field needs it.
    if (current && (/\b(?:date|depart\w*|return|check.?(?:in|out))\b/i.test(target.label) || field.matches('[aria-haspopup]'))) {
      let late: HTMLElement | undefined;
      const launcher = current;
      await until(() => !!(late = overlayField(launcher, target.label)), 450);
      if (late && !holds(late)) {
        field = late;
        focusOn(field);
        enterText(field, text);
        current = await until(() => !!holder(), 1200) ? holder() : undefined;
      }
    }
    if (!current || !holds(current)) return { failed: 'The field did not keep the text. Check the current fields.' };
    edited.add(current);
    const value = valueOf(current).slice(0, 80);
    if (submit) {
      const fresh = textbox(current);
      if (!fresh || (fresh.submitRisk !== 'none' && target.submitRisk === 'none')) return { verified: true, submitted: false };
      pressKey(current, 'Enter');
    }
    return { verified: true, ...(submit && { submitted: true }), ...(value.toLowerCase() !== wanted && { value }), ...(current !== target.element && { movedToFocusedField: true }),
      ...(!submit && visibleOption() && { suggestions: true }) };
  }

  return async (request: unknown, taskId?: string, resumeField = false): Promise<unknown> => {
    if (settlePage.safeParse(request).success) {
      await quiet();
      // Submitting a search often waits on the site's own request before the page starts to leave.
      if (submitted && !leaving) await until(() => leaving, 700);
      submitted = false;
      if (leaving) {
        // The next document answers instead. A download or mail link never leaves, so stop waiting then.
        await until(() => !leaving, 5000);
        watchLeaving(false);
        return { settled: true };
      }
      watchLeaving(false);
      await animations();
      // Results often arrive after the page itself has gone quiet.
      if (loading() && await until(() => !loading(), 6000)) await quiet();
      return { settled: true };
    }
    const observing = observePage.safeParse(request).data;
    const action = pageAction.safeParse(observing ? { tool: 'read' } : request).data ?? describeTarget.safeParse(request).data ??
      describePoint.safeParse(request).data;
    if (!action) return { error: 'Invalid page request.' };
    if (taskId !== owner) {
      handles.clear();
      edited = new WeakSet();
      owner = taskId;
    }
    try {
      if (action.tool === 'read') {
        handles.clear();
        return readContext(handles, idOf, edited, { ...action, ...(observing && { detail: observing.detail, level: observing.level }) });
      }
      if (action.tool === 'scroll') {
        const before = scrollY;
        const top = innerHeight * (action.direction === 'down' ? .8 : -.8);
        window.scrollBy({ top, behavior: 'instant' });
        if (scrollY !== before) return { scrolled: true };
        // App layouts often scroll an inner pane, not the document.
        const panes = [...document.querySelectorAll<HTMLElement>('main,section,div,ul')].filter(e =>
          e.scrollHeight > e.clientHeight + 40 && e.clientHeight > innerHeight / 3 && /auto|scroll/.test(getComputedStyle(e).overflowY));
        const pane = panes.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0];
        const inner = pane?.scrollTop;
        pane?.scrollBy({ top, behavior: 'instant' });
        return { scrolled: !!pane && pane.scrollTop !== inner };
      }

      if (action.tool === 'describe-point') {
        const point = pointAt(action.x, action.y);
        pointed = 'failed' in point ? undefined : point;
        if ('failed' in point) return point;
        const rect = point.target ? point.element.getBoundingClientRect() : undefined;
        if (action.preview) preview?.(rect ? point.element : { getBoundingClientRect: () =>
          new DOMRect(action.x / 1000 * innerWidth - 12, action.y / 1000 * innerHeight - 12, 24, 24) }, 'click');
        return { label: point.label, role: point.target?.role ?? 'surface', risk: point.risk, paymentPage: hasPaymentForm() };
      }
      if (action.tool === 'click_at') {
        const point = pointAt(action.x, action.y);
        // Only what was reviewed a moment ago may be clicked.
        if ('failed' in point || !pointed || point.element !== pointed.element || point.label !== pointed.label || point.risk !== pointed.risk) {
          return { stale: true, reason: 'identity', error: 'The page changed under that position.' };
        }
        pointed = undefined;
        watchLeaving(true);
        return await watchPlayback(async () => {
          const click = () => clickPoint(point.element, point.x, point.y, action.button === 'right');
          if (point.element instanceof HTMLVideoElement && action.button !== 'right') await clickPlayer(point.element, click);
          else click();
          return { dispatched: true, on: point.label };
        }, () => leaving);
      }
      if (action.tool === 'press' && !action.id) {
        watchLeaving(true);
        return await watchPlayback(() => pressOnPage(action.keys, () => leaving), () => leaving);
      }

      // Text may be live (prices, countdowns). Element, role, risk and any user edit must still match.
      const id = action.id!;
      const previous = handles.get(id);
      const current = previous?.element.isConnected && inspectTarget(previous.element);
      const editing = action.tool === 'type' || action.tool === 'select' || (action.tool === 'describe' && !!action.preview);
      const reason = !previous ? 'expired-id' : !previous.element.isConnected ? 'removed' : !current ? 'eligibility'
        : current.role !== previous.role || current.risk !== previous.risk || current.submitRisk !== previous.submitRisk ||
          current.href !== previous.href || current.group !== previous.group ? 'identity'
        : resumeField && current.label !== previous.label ? 'identity'
        : editing && current.original !== previous.original ? 'value' : undefined;
      if (!previous || !current || reason) {
        if (previous) handles.delete(id);
        return { stale: true, reason, error: 'Target unavailable or changed. Read the page again.' };
      }
      if (action.tool === 'describe') {
        if (action.preview) preview?.(current.point, action.preview);
        return { label: current.group ? `${current.group} / ${current.label}` : current.label,
          role: current.role, risk: current.risk, paymentPage: hasPaymentForm(),
          ...(current.submitRisk && { submitRisk: current.submitRisk }), ...(current.option && { option: true }),
          ...(current.href && { href: current.href }), ...(current.blank && { blank: true }),
          ...(current.options && { options: previous.options }) };
      }

      // One dispatch per read. A repeated call needs a fresh observation first.
      handles.clear();
      watchLeaving(true);
      submitted = action.tool === 'press' ? action.keys.some(key => parseChord(key)!.keys.includes('Enter')) : action.tool === 'type' ? !!action.submit
        : action.tool === 'click' && (!!current.option || current.element.matches('[type=submit],form button:not([type])'));
      if (action.tool === 'press') {
        if (current.role === 'textbox' && writtenText(action.keys.map(key => parseChord(key)!)).trim()) {
          return { failed: 'Use type to write text in a field.' };
        }
        const unchanged = () => {
          const now = !leaving && current.element.isConnected && inspectTarget(current.element);
          return !!now && now.role === current.role && now.risk === current.risk && now.submitRisk === current.submitRisk && now.href === current.href;
        };
        return await watchPlayback(() => pressKeys(current.element, action.keys, unchanged), () => leaving);
      }
      if (action.tool === 'click') {
        return await watchPlayback(async () => {
          if (current.element instanceof HTMLVideoElement) await clickPlayer(current.element, () => clickElement(current.element));
          else clickElement(current.point);
          return { dispatched: true };
        }, () => leaving);
      }
      if (action.tool === 'select') {
        const field = current.element as HTMLSelectElement;
        const option = previous.options?.find(item => item.index === action.index);
        if (current.role !== 'select' || !option || !current.options?.some(item => item.index === action.index && item.label === option.label)) {
          return { failed: 'Option changed. Use a current option index.' };
        }
        field.selectedIndex = action.index;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
        return field.selectedIndex === action.index ? { verified: true } : { failed: 'The selection did not stick.' };
      }
      if (current.role !== 'textbox') return { failed: 'Only textboxes accept text.' };
      // Resume approval is bound to this exact empty field. Never follow focus into a launcher.
      if (resumeField) {
        const field = current.element;
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) ||
            field.value || action.submit || (field.maxLength >= 0 && action.text.length > field.maxLength)) {
          return { failed: 'Choose an empty native field that fits this value.' };
        }
        focusOn(field);
        const latest = inspectTarget(field);
        if (focused() !== field || latest?.label !== current.label || latest.group !== current.group || field.value) {
          return { failed: 'The reviewed field changed.' };
        }
        enterText(field, action.text);
        if (!field.isConnected || field.value !== action.text) return { failed: 'Check the field before continuing.' };
        edited.add(field);
        return { verified: true };
      }
      return await type(current, action.text, !!action.submit);
    } catch {
      handles.clear();
      return { error: 'Could not verify the page operation. Read the page again.' };
    }
  };
}
