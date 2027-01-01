import { browser } from 'wxt/browser';
import { sendToDocument } from './page-channel';
import { tabPage } from './tab-list';
import { discardApproved, DiscardError, reviewDiscard, UnclearTab } from './discard';
import type { Action } from '../agent/tools';
import type { Progress } from '../protocol/agent';
import type { PageAction, ReadLevel } from '../protocol/page-tools';
import { readDocuments } from '../documents/retry';
import { quotes, type ResumeMode } from '../documents/resume';
import { getDocumentFile, listDocuments } from '../documents';
import { providerPermission } from '../settings/provider';
import { trace } from '../agent/diagnostics';
import { mayActivate, mayNavigate, maySwitch, privateText } from '../agent/policy';
import { parseChord, writtenText } from '../protocol/keys';
import type { PageDetail } from '../agent/compact';
import { readPages } from './read-pages';
import { z } from '../protocol/schema';

const risk = z.enum(['none', 'book', 'commit']);
const described = z.object({ label: z.string().min(1), role: z.string(), risk, submitRisk: risk.optional(),
  paymentPage: z.boolean(), href: z.string().optional(), blank: z.boolean().optional(),
  options: z.array(z.object({ index: z.number(), label: z.string() })).optional() });

export class TaskError extends Error {}
export class StaleTarget extends TaskError {}
export class UncertainEffect extends TaskError {
  constructor() { super('The page did not confirm the action. Check for changes before starting again.'); }
}

export type Scope = { tabId: number; windowId: number; url: string; documentKey: string; documentId?: string };
export type Policy = { goal: string; said: string; memories: string[]; preferences: string[]; suspicious: boolean; links: string[]; resume?: ResumeMode;
  // The user shared the screen of this site for the whole task, so its canvas may be clicked too.
  screen?: boolean };

export function browserExecutor(scope: Scope, signal: AbortSignal, policy: Policy, taskId: string) {
  const { goal, said, memories, preferences, suspicious, links, screen, resume } = policy;
  const { origin } = new URL(scope.url);
  async function page(action: PageAction | { tool: 'describe'; id: string; preview?: string } | { tool: 'settle' } | { tool: 'observe'; detail: PageDetail; level?: ReadLevel } |
    { tool: 'describe-point'; x: number; y: number; preview?: boolean } |
    { tool: 'prepare-file'; label: string } |
    { type: 'attach-once'; ticket: string; index: number; name: string; mime: string; bytes: string }) {
    signal.throwIfAborted();
    const tool = 'tool' in action ? action.tool : action.type;
    const write = ['click', 'click_at', 'press', 'type', 'select', 'attach-once'].includes(tool);
    if (write) {
      const tab = await browser.tabs.get(scope.tabId);
      if (!tab.active || tab.windowId !== scope.windowId || (tab.url && tab.url !== scope.url)) {
        throw new StaleTarget('The active page changed before the action.');
      }
    }
    const message = { type: 'agent-page', documentKey: scope.documentKey, action, taskId, resumeField: resume === 'facts',
      ...(write && { url: scope.url }) };
    let result: unknown;
    // The top frame checks its own document key, so a message can never reach a later page.
    // A missing response to a write is ambiguous and is never sent twice.
    const attempts = tool === 'read' || tool === 'observe' || tool === 'describe' || tool === 'describe-point' ? 3 : 1;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (attempt > 1) await new Promise(resolve => setTimeout(resolve, 100 * attempt));
      signal.throwIfAborted();
      try {
        result = await sendToDocument(scope.tabId, scope.documentKey, message, signal);
        if (result) break;
        trace('page.channel', { tab: scope.tabId, tool, attempt, reason: 'missing-response' });
      } catch (error) {
        const missing = error instanceof Error && /receiving end|establish connection/i.test(error.message);
        trace('page.channel', { tab: scope.tabId, tool, attempt, reason: missing ? 'no-listener' : 'port-closed' });
      }
    }
    signal.throwIfAborted();
    if (!result || typeof result !== 'object') {
      // A click or Enter that leaves the page often closes the channel before it can answer.
      if (tool === 'click' || tool === 'click_at' || tool === 'press' || tool === 'type') return { dispatched: true, unconfirmed: true };
      if (write) throw new UncertainEffect();
      throw new TaskError('Lost contact with the page. Check for changes before retrying.');
    }
    if ('stale' in result) {
      const reason = 'reason' in result && typeof result.reason === 'string' &&
        ['expired-id','removed','eligibility','identity','value'].includes(result.reason) ? result.reason : 'changed';
      trace('page.stale', { tab: scope.tabId, tool, reason });
      throw new StaleTarget('The target changed before the action. Check the page and try again.');
    }
    if ('error' in result) {
      trace('page.reject', { tab: scope.tabId, tool, reason: 'verification' });
      if (write) throw new UncertainEffect();
      if (tool === 'prepare-file') {
        throw new TaskError('Could not match one empty upload field. Choose it in Add files / Documents.');
      }
      throw new TaskError('The page operation could not be verified. Check the field before retrying.');
    }
    if ((tool === 'read' || tool === 'observe') && 'elements' in result && Array.isArray(result.elements)) {
      trace('page.snapshot', { tab: scope.tabId, count: result.elements.length, options: result.elements.filter(e => e.option).length });
    }
    return result;
  }

  async function tabs(action: Extract<Action, { tool: 'tabs' }>) {
    if (!await browser.permissions.contains({ permissions: ['tabs'] })) return { error: 'Tab access required.' };
    const open = await browser.tabs.query({ windowId: scope.windowId });
    if (!await browser.permissions.contains({ permissions: ['tabs'] })) return { error: 'Tab access revoked.' };
    return tabPage(open, action, scope.tabId);
  }

  // Only addresses the user or the page supplied are read without a review, as with navigate.
  async function destinations(items: string[]) {
    const urls = await Promise.all(items.map(async item => {
      const url = /^https?:/i.test(item) ? item : described.parse(await page({ tool: 'describe', id: item })).href;
      if (!url || !URL.canParse(url)) throw new TaskError('read_pages takes IDs of listed links or full URLs.');
      const parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) throw new TaskError('Unsafe destination.');
      if (!await browser.permissions.contains({ origins: [providerPermission(parsed.href)] })) throw new TaskError(`OpenTabs has no access to ${parsed.hostname}.`);
      return { url: parsed.href, automatic: !/^https?:/i.test(item) || mayNavigate(goal, said, parsed.href, scope.url, links.includes(parsed.href), memories, preferences) };
    }));
    return urls.filter((item, index) => urls.findIndex(other => other.url === item.url) === index);
  }

  function discardFailure(error: unknown): never {
    signal.throwIfAborted();
    throw new TaskError(error instanceof DiscardError ? error.message : 'Cannot check that tab for media or unsaved work. Left it loaded.');
  }

  let reading: string[] = [];
  let opens: string | undefined;
  async function prompt(action: Action, preview = false): Promise<Progress['prompt']> {
    if (action.tool === 'discard_tab') {
      if (!goal || ![goal, said.split('\n').at(-1)!].some(text => text.toLowerCase().includes(action.query.toLowerCase()))) throw new TaskError('Ask the user for the tab title or site to unload.');
      return reviewDiscard(browser, scope, action.query, signal).catch(error => {
        if (error instanceof UnclearTab) return { kind: 'question' as const, text: error.message, choices: [] };
        return discardFailure(error);
      });
    }
    if (action.tool === 'ask') return { kind: 'question', text: action.question, choices: action.choices ?? [] };
    let text: string;
    let destination: string | undefined;
    let automatic = false;
    const chords = action.tool === 'press' ? action.keys.map(key => parseChord(key)!) : [];
    const presses = (...keys: string[]) => chords.some(chord => chord.keys.some(key => keys.includes(key)));
    if (action.tool === 'attach') {
      const target = await page({ tool: 'prepare-file', label: action.label });
      if (!('ticket' in target) || typeof target.ticket !== 'string' || !('label' in target) ||
          typeof target.label !== 'string') throw new TaskError('Choose a file field using Add files / Documents.');
      const files = (await readDocuments(listDocuments, signal)).filter(file => file.mode === 'copy').map(file => ({
        id: file.id, label: `${file.name} · ${file.size} bytes · ${new Date(file.createdAt).toLocaleString()}`,
      }));
      if (!files.length) throw new TaskError('No saved copies. Open Add files / Documents to import or reselect a file.');
      return { kind: 'attachment', choices: ['Decline'], attachment: { ticket: target.ticket, index: 0, files },
        text: `${origin}\nAttach to: ${target.label}\nThis site can read or upload your file immediately.` };
    }
    if (action.tool === 'click_at') {
      const found = await page({ tool: 'describe-point', x: action.x, y: action.y, ...(preview && { preview }) });
      if ('failed' in found) throw new TaskError(String(found.failed));
      const target = described.parse(found);
      // A canvas or empty area has no label to judge, so it needs the shared screen.
      const opaque = target.role === 'surface' && /^(?:canvas|page area)$/.test(target.label);
      automatic = mayActivate(goal, target.risk, target.paymentPage) && (!opaque || (!!screen && !target.paymentPage));
      text = `${origin}\n${action.button === 'right' ? 'Right-click' : 'Click'} at ${Math.round(action.x / 10)}% across, ${Math.round(action.y / 10)}% down: ${target.label}`;
    } else if (action.tool === 'press' && !action.id) {
      // Keys sent to the page itself activate no control, so they need no review. Spelling out private text does.
      automatic = !!goal && !privateText(writtenText(chords), said, memories, preferences);
      text = `${origin}\nPress ${action.keys.join(', ')} on the page`;
    } else if (action.tool === 'read_pages') {
      const targets = await destinations(action.links);
      reading = targets.map(target => target.url);
      automatic = !!goal && targets.every(target => target.automatic);
      text = `Read these pages in background tabs and share their text with your provider?\n${reading.join('\n')}`;
    } else if (action.tool === 'click' || action.tool === 'type' || action.tool === 'select' || action.tool === 'press') {
      const target = described.parse(await page({ tool: 'describe', id: action.id!, ...(preview && { preview: action.tool }) }));
      const enters = presses('Enter') || (action.tool === 'type' && action.submit);
      const activates = action.tool === 'click' || presses('Enter', 'Space');
      // Enter in a text field submits it; anywhere else it activates the control itself.
      const risk = target.role === 'textbox' ? (enters ? target.submitRisk ?? 'commit' : 'none') : activates ? target.risk : 'none';
      // Details drawn from a resume are personal, so only words the user wrote in this chat skip the review.
      const entered = action.tool === 'type' ? action.text : action.tool === 'select' ? '' : undefined;
      const unasked = resume === 'text' && entered !== undefined && !(entered.trim() && quotes([said], entered));
      automatic = resume !== 'facts' && !unasked && mayActivate(goal, risk, target.paymentPage) &&
        !privateText(action.tool === 'type' ? action.text : writtenText(chords), said, memories, preferences);
      text = `${origin}\n${action.tool === 'click' ? 'Click' : 'Replace text in'}: ${target.label}`;
      if (action.tool === 'press') text = `${origin}\nPress ${action.keys.join(', ')} on: ${target.label}`;
      if (action.tool === 'type') text += `\nText: ${JSON.stringify(action.text)}${action.submit ? '\nThen press Enter' : ''}`;
      if (unasked && entered && !quotes(memories, entered)) text += '\nNot found word for word in your resume. Check it first.';
      if (action.tool === 'select') {
        const option = target.options?.find(item => item.index === action.index);
        if (!option) throw new StaleTarget('Option unavailable');
        text = `${origin}\nSelect in ${target.label}: ${JSON.stringify(option.label)} (${action.index})`;
      }
      // Scripted clicks cannot open tabs themselves, so the worker opens links that ask for one.
      if (action.tool === 'click' && target.blank && target.href) opens = target.href;
    } else if (action.tool === 'navigate') {
      destination = new URL(action.url).href;
      automatic = mayNavigate(goal, said, destination, scope.url, links.includes(destination), memories, preferences);
      text = `Open in ${action.newTab ? 'a new tab' : 'this tab'}?\n${destination}`;
    } else if (action.tool === 'switch_tab') {
      if (!await browser.permissions.contains({ permissions: ['tabs'] })) throw new TaskError('Tab access required.');
      const target = await browser.tabs.get(action.tabId).catch(() => undefined);
      if (!target?.url || target.windowId !== scope.windowId || target.incognito || target.active ||
          !/^https?:\/\//.test(target.url)) throw new TaskError('That tab is unavailable. Look it up again.');
      const url = new URL(target.url);
      if (url.username || url.password) throw new TaskError('Unsafe destination.');
      destination = url.href;
      automatic = maySwitch(goal, target.title ?? '', destination);
      text = `Switch to tab ${action.tabId}?\n${destination}`;
    } else return;
    automatic &&= !suspicious;
    if (suspicious) text = `Possible instructions in page content. Check this action against your request.\n${text}`;
    if (destination) {
      const access = await browser.permissions.contains({ origins: [providerPermission(destination)] });
      text += '\nContinue shares the destination page and permitted recent tabs with your provider.' +
        (access ? '' : ' If the panel is hidden, open OpenTabs there from the toolbar.');
      return { kind: 'approval', text, choices: ['Allow & continue', 'Allow & pause', 'Decline'], destination,
        automatic: automatic && access };
    }
    return { kind: 'approval', text, choices: ['Allow once', 'Decline'], automatic };
  }

  async function execute(action: Exclude<Action, { tool: 'screenshot' }>, requested?: Progress['prompt'], answer?: string) {
    if (action.tool === 'discard_tab') {
      return discardApproved(browser, scope, action.query, signal, requested, answer).catch(discardFailure);
    }
    if (action.tool === 'attach') {
      const approval = requested?.attachment;
      if (requested?.kind !== 'attachment' || !approval || !answer ||
          !approval.files.some(file => file.id === answer)) throw new TaskError('Select a saved copy first.');
      const file = await readDocuments(() => getDocumentFile(answer), signal).catch(() => { throw new TaskError('Saved copy unavailable. Check Documents.'); });
      const bytes = new Uint8Array(await file.arrayBuffer()).toBase64();
      const result = await page({ type: 'attach-once', ticket: approval.ticket, index: approval.index,
        name: file.name, mime: file.type, bytes });
      if (!('attached' in result) || result.attached !== true) {
        throw new TaskError('Could not verify attachment. Check the file field before trying again.');
      }
      return { attached: true };
    }
    opens = undefined;
    // Recompute the approval at execution time. The model cannot supply the confirmation.
    const required = await prompt(action, true);
    signal.throwIfAborted();
    // An automatic step must still qualify. A reviewed one must match exactly what the user saw.
    if (required?.kind === 'approval' && (requested?.kind !== 'approval' || required.destination !== requested.destination ||
        (requested.automatic ? !required.automatic : required.text !== requested.text || !answer ||
          !required.choices.includes(answer) || answer === 'Decline'))) {
      throw new StaleTarget('The destination or action changed before execution.');
    }
    if (['type', 'select', 'click', 'click_at', 'press'].includes(action.tool)) {
      await new Promise(resolve => setTimeout(resolve, 190));
      signal.throwIfAborted();
    }
    switch (action.tool) {
      case 'ask': return { answer };
      case 'todos': return { updated: true };
      // Fetch just before the next provider call. Never replay tab metadata in step history.
      case 'tabs': return { requested: true };
      case 'read_pages': return readPages(reading, scope.windowId, taskId, signal, action.query);
      case 'wait':
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, action.ms);
          signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
        });
        return { waited: action.ms };
      case 'switch_tab':
      case 'navigate': {
        const url = required?.destination;
        if (!url) throw new Error('Missing destination');
        const tab = action.tool === 'switch_tab'
          ? await browser.tabs.update(action.tabId, { active: true })
          : action.newTab ? await browser.tabs.create({ url, windowId: scope.windowId })
            : await browser.tabs.update(scope.tabId, { url });
        if (!tab?.id || tab.windowId !== scope.windowId ||
            (action.tool === 'switch_tab' && tab.url !== url)) throw new TaskError('Destination changed.');
        return { tabId: tab.id, url };
      }
      case 'click':
        if (opens) {
          const tab = await browser.tabs.create({ url: opens, windowId: scope.windowId, openerTabId: scope.tabId });
          if (!tab.id) throw new TaskError('Could not open the link.');
          return { tabId: tab.id, url: opens };
        }
        return page(action);
      default: return page(action);
    }
  }

  async function observe(detail: PageDetail, level?: ReadLevel) {
    const request = { tool: 'observe' as const, detail, ...(level && { level }) };
    let currentPage = await page(request);
    for (let wait = 400; 'limited' in currentPage && wait <= 1600; wait *= 2) {
      await new Promise(resolve => setTimeout(resolve, wait));
      currentPage = await page(request);
    }
    return { origin, currentPage };
  }
  async function recentTabs(lookup?: Extract<Action, { tool: 'tabs' }>) {
    if (lookup) return tabs(lookup);
    const result = await tabs({ tool: 'tabs' });
    return 'tabs' in result ? result.tabs : undefined;
  }
  return { observe, execute, prompt, recentTabs, settle: () => page({ tool: 'settle' }) };
}
