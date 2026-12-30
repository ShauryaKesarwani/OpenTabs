import type { Scope } from '../browser/agent-executor';
import type { AgentStart, Offer } from '../protocol/agent';
import type { Context } from './loop';
import type { Action } from './tools';

export type Navigation = Extract<Action, { tool: 'navigate' | 'switch_tab' }>;
type Provider = Pick<AgentStart, 'baseUrl' | 'model'>;
export type Continuation = Provider & Offer & {
  tabId: number;
  windowId: number;
  url: string;
  deadline: number;
  reservedTokens?: number;
  previousTools: string[];
  action: Navigation;
  id: string;
  arriving: boolean;
};

export function matches(item: Continuation, scope: Scope, provider: Provider, now = Date.now()) {
  return item.expires > now && item.tabId === scope.tabId && item.windowId === scope.windowId &&
    item.url === scope.url && item.baseUrl === provider.baseUrl && item.model === provider.model;
}

// Used after Allow & pause, or when OpenTabs has no access to the destination yet.
// Carry the original request and reconciliation metadata, never old handles, approvals or page data.
export function resumedContext(item: Continuation): Context {
  return {
    browserMode: true, memories: [], messages: item.messages,
    previousTools: item.previousTools, reservedTokens: item.reservedTokens,
    steps: [{ action: item.action, id: item.id, result: {
      arrived: true, resumedByUser: true, redirected: !!item.redirected, previouslyExecutedTools: item.previousTools,
    } }],
  };
}
