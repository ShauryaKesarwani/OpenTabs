import type { Action } from '../agent/tools';

type Tab = {
  id?: number; active: boolean; incognito: boolean; title?: string; url?: string;
  discarded?: boolean; frozen?: boolean; lastAccessed?: number;
};

export function tabPage(open: Tab[], action: Extract<Action, { tool: 'tabs' }>) {
  const start = action.offset ?? 0;
  const term = action.query?.toLowerCase().trim() ?? '';
  const matches = open.toSorted((a,b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0)).flatMap(tab => {
    const unloaded = !!(tab.discarded || tab.frozen);
    if (!tab.id || tab.incognito || !tab.url || !/^https?:\/\//.test(tab.url) ||
        (unloaded && !action.includeUnloaded)) return [];
    const origin = new URL(tab.url).origin;
    const title = tab.title?.slice(0,100) ?? '';
    return `${origin} ${tab.title ?? ''}`.toLowerCase().includes(term)
      ? [{ tabId: tab.id, origin, title, active: tab.active, unloaded }] : [];
  });
  return { tabs: matches.slice(start, start + 20), total: matches.length,
    nextOffset: start + 20 < matches.length ? start + 20 : null };
}
