import { browser } from 'wxt/browser';
import type { Action } from '../agent/tools';
import type { Progress } from '../protocol/agent';
import type { PageAction } from '../protocol/page-tools';

export type Scope = { tabId: number; windowId: number; url: string; documentKey: string; documentId?: string };

export function browserExecutor(scope: Scope, signal: AbortSignal) {
  const origin = new URL(scope.url).origin;
  async function page(action: PageAction | { tool: 'describe'; id: string }) {
    signal.throwIfAborted();
    const result: unknown = await browser.tabs.sendMessage(scope.tabId, {
      type: 'agent-page', documentKey: scope.documentKey, url: scope.url, action,
    }, { frameId: 0, ...(scope.documentId ? { documentId: scope.documentId } : {}) });
    signal.throwIfAborted();
    if (!result || typeof result !== 'object' || 'error' in result) throw new Error('Page changed');
    return result;
  }

  async function tabs() {
    if (!await browser.permissions.contains({ permissions: ['tabs'] })) return [];
    const open = await browser.tabs.query({ windowId: scope.windowId });
    return open.flatMap((tab) => tab.id && !tab.incognito && tab.url && /^https?:\/\//.test(tab.url)
      ? [{ tabId: tab.id, origin: new URL(tab.url).origin, title: tab.title?.slice(0, 100), active: tab.active }]
      : []).slice(0, 24);
  }

  async function prompt(action: Action): Promise<Progress['prompt']> {
    if (action.tool === 'ask') return { kind: 'question', text: action.question, choices: action.choices };
    let text: string;
    let destination: string | undefined;
    if (action.tool === 'click' || action.tool === 'type') {
      const target = await page({ tool: 'describe', id: action.id });
      if (!('label' in target) || typeof target.label !== 'string' || !target.label.trim()) throw new Error('Stale target');
      text = `${origin}\n${action.tool === 'click' ? 'Click' : 'Replace text in'}: ${target.label.slice(0, 200)}`;
      if (action.tool === 'type') text += `\nText: ${JSON.stringify(action.text)}`;
    } else if (action.tool === 'navigate') {
      destination = new URL(action.url).href;
      text = `Open in ${action.newTab ? 'a new tab' : 'this tab'} and pause?\n${destination}`;
    } else if (action.tool === 'switch_tab') {
      if (!(await tabs()).some(tab => tab.tabId === action.tabId)) throw new Error('Tab unavailable');
      const target = await browser.tabs.get(action.tabId);
      if (!target.url || target.windowId !== scope.windowId || target.incognito || target.active ||
          target.status !== 'complete' || !/^https?:\/\//.test(target.url)) throw new Error('Tab changed');
      const url = new URL(target.url);
      if (url.username || url.password) throw new Error('Unsafe destination');
      destination = url.href;
      text = `Switch to tab ${action.tabId} and pause?\n${destination}`;
    } else return;
    if (destination) text += '\nKeep the goal locally for up to 2 minutes. Choose Resume on arrival.';
    return { kind: 'approval', text, choices: ['Allow once', 'Decline'], destination };
  }

  async function execute(action: Action, requested?: Progress['prompt'], answer?: string) {
    if (action.tool === 'switch_tab' || action.tool === 'navigate') await page({ tool: 'read' });
    // Recompute the approval at execution time. The model cannot supply the confirmation.
    const required = await prompt(action);
    signal.throwIfAborted();
    if (required?.kind === 'approval' && (requested?.kind !== 'approval' ||
        required.text !== requested.text || answer !== 'Allow once')) throw new Error('Approval missing or stale');
    switch (action.tool) {
      case 'ask': return { answer };
      case 'todos': return { updated: true };
      case 'tabs': return tabs();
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
    const [currentPage, openTabs] = await Promise.all([page({ tool: 'read' }), tabs()]);
    return { origin, currentPage, openTabs };
  }
  return { observe, execute, prompt, tabs };
}
