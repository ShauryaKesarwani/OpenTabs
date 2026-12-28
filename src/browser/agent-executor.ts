import { browser } from 'wxt/browser';
import { tabPage } from './tab-list';
import type { Action } from '../agent/tools';
import type { Progress } from '../protocol/agent';
import type { PageAction } from '../protocol/page-tools';
import { getDocumentFile, listDocuments } from '../documents';
import { providerPermission } from '../settings/provider';

export class TaskError extends Error {}
export class StaleTarget extends TaskError {}

export type Scope = { tabId: number; windowId: number; url: string; documentKey: string; documentId?: string };

export function browserExecutor(scope: Scope, signal: AbortSignal) {
  const origin = new URL(scope.url).origin;
  async function page(action: PageAction | { tool: 'describe'; id: string } |
    { tool: 'prepare-file'; label: string } |
    { type: 'attach-once'; ticket: string; index: number; name: string; mime: string; bytes: string }) {
    signal.throwIfAborted();
    const result: unknown = await browser.tabs.sendMessage(scope.tabId, {
      type: 'agent-page', documentKey: scope.documentKey, url: scope.url, action,
    }, { frameId: 0, ...(scope.documentId ? { documentId: scope.documentId } : {}) }).catch(() => undefined);
    signal.throwIfAborted();
    if (!result || typeof result !== 'object') throw new TaskError('Lost contact with the page. Check for changes before retrying.');
    if ('stale' in result) throw new StaleTarget('The field changed. No action taken. Review the page and try again.');
    if ('error' in result) {
      if ('tool' in action && action.tool === 'prepare-file') {
        throw new TaskError('Could not match one empty upload field. Choose it in Add files / Documents.');
      }
      throw new TaskError('The page operation could not be verified. Check the field before retrying.');
    }
    return result;
  }

  async function tabs(action: Extract<Action, { tool: 'tabs' }>) {
    if (!await browser.permissions.contains({ permissions: ['tabs'] })) return { error: 'Tab access required.' };
    const open = await browser.tabs.query({ windowId: scope.windowId });
    return tabPage(open, action);
  }

  async function prompt(action: Action): Promise<Progress['prompt']> {
    if (action.tool === 'ask') return { kind: 'question', text: action.question, choices: action.choices };
    let text: string;
    let destination: string | undefined;
    if (action.tool === 'attach') {
      const target = await page({ tool: 'prepare-file', label: action.label });
      if (!('ticket' in target) || typeof target.ticket !== 'string' || !('label' in target) ||
          typeof target.label !== 'string') throw new TaskError('Choose a file field using Add files / Documents.');
      const files = (await listDocuments()).filter(file => file.mode === 'copy').map(file => ({
        id: file.id, label: `${file.name} · ${file.size} bytes · ${new Date(file.createdAt).toLocaleString()}`,
      }));
      if (!files.length) throw new TaskError('No saved copies. Open Add files / Documents to import or reselect a file.');
      return { kind: 'attachment', choices: ['Decline'], attachment: { ticket: target.ticket, index: 0, files },
        text: `${origin}\nAttach to: ${target.label}\nThis site can read or upload your file immediately.` };
    }
    if (action.tool === 'search') {
      const target = await page({ tool: 'describe', id: action.id });
      if (!('search' in target) || typeof target.search !== 'string' || new URL(target.search).origin !== origin ||
          !('query' in target) || typeof target.query !== 'string') {
        throw new TaskError('No eligible search form. Check the query and press Search on the page.');
      }
      destination = target.search;
      const url = new URL(destination);
      text = `Search this site for ${JSON.stringify(target.query)}?\n${url.origin}${url.pathname}`;
    } else if (action.tool === 'click' || action.tool === 'type' || action.tool === 'select') {
      const target = await page({ tool: 'describe', id: action.id });
      if (!('label' in target) || typeof target.label !== 'string' || !target.label.trim()) throw new Error('Stale target');
      text = `${origin}\n${action.tool === 'click' ? 'Click' : 'Replace text in'}: ${target.label.slice(0, 200)}`;
      if (action.tool === 'type') text += `\nText: ${JSON.stringify(action.text)}`;
      if (action.tool === 'select') {
        const option = 'options' in target && Array.isArray(target.options) &&
          target.options.find(item => item.index === action.index);
        if (!option || typeof option.label !== 'string') throw Error('Option unavailable');
        text = `${origin}\nSelect in ${target.label}: ${JSON.stringify(option.label)} (${action.index})`;
      }
    } else if (action.tool === 'navigate') {
      destination = new URL(action.url).href;
      text = `Open in ${action.newTab ? 'a new tab' : 'this tab'}?\n${destination}`;
    } else if (action.tool === 'switch_tab') {
      if (!await browser.permissions.contains({ permissions: ['tabs'] })) throw new Error('Tab unavailable');
      const target = await browser.tabs.get(action.tabId);
      if (!target.url || target.windowId !== scope.windowId || target.incognito || target.active ||
          target.status !== 'complete' || !/^https?:\/\//.test(target.url)) throw new Error('Tab changed');
      const url = new URL(target.url);
      if (url.username || url.password) throw new Error('Unsafe destination');
      destination = url.href;
      text = `Switch to tab ${action.tabId}?\n${destination}`;
    } else return;
    if (destination) {
      const access = await browser.permissions.contains({ origins: [providerPermission(destination)] });
      text += '\nContinue shares the destination page and permitted recent tabs with your provider.' +
        (access ? '' : ' If the panel is hidden, open OpenTabs there from the toolbar.');
      return { kind: 'approval', text, choices: ['Allow & continue', 'Allow & pause', 'Decline'], destination };
    }
    return { kind: 'approval', text, choices: ['Allow once', 'Decline'], destination };
  }

  async function execute(action: Action, requested?: Progress['prompt'], answer?: string) {
    if (action.tool === 'attach') {
      const approval = requested?.attachment;
      if (requested?.kind !== 'attachment' || !approval || !answer ||
          !approval.files.some(file => file.id === answer)) throw new TaskError('Select a saved copy first.');
      const file = await getDocumentFile(answer).catch(() => { throw new TaskError('Saved copy unavailable. Check Documents.'); });
      const bytes = new Uint8Array(await file.arrayBuffer()).toBase64();
      const result = await page({ type: 'attach-once', ticket: approval.ticket, index: approval.index,
        name: file.name, mime: file.type, bytes });
      if (!('attached' in result) || result.attached !== true) {
        throw new TaskError('Could not verify attachment. Check the file field before trying again.');
      }
      return { attached: true };
    }
    if (action.tool === 'switch_tab' || action.tool === 'navigate') await page({ tool: 'read' });
    // Recompute the approval at execution time. The model cannot supply the confirmation.
    const required = await prompt(action);
    signal.throwIfAborted();
    if (required?.kind === 'approval' && (requested?.kind !== 'approval' ||
        required.text !== requested.text || required.destination !== requested.destination ||
        !answer || !required.choices.includes(answer) || answer === 'Decline')) throw new TaskError('Approval expired or the target changed.');
    switch (action.tool) {
      case 'ask': return { answer };
      case 'todos': return { updated: true };
      case 'tabs': return tabs(action);
      case 'search': {
        const url = required?.destination;
        if (!url) throw new TaskError('Search destination unavailable.');
        const result = await page(action);
        if (!('dispatched' in result) || !result.dispatched) throw new TaskError('Check whether the search ran.');
        return { tabId: scope.tabId, url };
      }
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
            (action.tool === 'switch_tab' && tab.url !== url)) throw new Error('Destination changed');
        return { tabId: tab.id, url };
      }
      default: return page(action);
    }
  }

  async function observe() {
    let currentPage = await page({ tool: 'read' });
    if ('limited' in currentPage) {
      await new Promise(resolve => setTimeout(resolve, 450));
      currentPage = await page({ tool: 'read' });
    }
    return { origin, currentPage };
  }
  async function recentTabs() {
    const result = await tabs({ tool: 'tabs' });
    return 'tabs' in result ? result.tabs.slice(0, 10) : undefined;
  }
  return { observe, execute, prompt, recentTabs };
}
