import type { Action } from '../agent/tools';

export type Tab = {
  id?: number; active: boolean; incognito: boolean; title?: string; url?: string;
  discarded?: boolean; frozen?: boolean; status?: string; pendingUrl?: string; lastAccessed?: number;
};

// The page observation already supplies the task tab, even if it isn't active.
const otherTabLimit = 9;

export function matchesTab(tab: Tab, term: string) {
  if (tab.incognito !== false || !tab.id || !Number.isSafeInteger(tab.id) || tab.id < 0 ||
      !tab.url || !/^https?:\/\//.test(tab.url) || !URL.canParse(tab.url)) return false;
  const url = new URL(tab.url);
  return !url.username && !url.password &&
    (url.origin.toLowerCase().includes(term) || (tab.title ?? '').toLowerCase().includes(term));
}

function accessed({ lastAccessed }: Tab) {
  return lastAccessed && Number.isFinite(lastAccessed) && lastAccessed > 0 ? lastAccessed : 0;
}

export function tabPage(open: Tab[], action: Extract<Action, { tool: 'tabs' }>, currentId: number) {
  const start = action.offset ?? 0;
  const term = action.query?.toLowerCase().trim() ?? '';
  const seen = new Set([currentId]);
  const matches = open.toSorted((a, b) => accessed(b) - accessed(a)).flatMap(tab => {
    if (!tab.id || !tab.url || seen.has(tab.id) || !matchesTab(tab, term)) return [];
    const unloaded = !!(tab.discarded || tab.frozen || tab.status === 'unloaded');
    if (unloaded ? !action.includeUnloaded : tab.status !== 'complete' || tab.pendingUrl) return [];
    seen.add(tab.id);
    return [{ tabId: tab.id, origin: new URL(tab.url).origin, title: tab.title?.slice(0, 100) ?? '',
      active: tab.active, unloaded }];
  });
  const end = start + otherTabLimit;
  return { tabs: matches.slice(start, end), total: matches.length, nextOffset: end < matches.length ? end : null };
}
