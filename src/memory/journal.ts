export interface JournalEntry {
  id: string;
  date: string;
  createdAt: number;
  text: string;
  source: 'user' | 'activity';
}
export const journalLimit = 100;
export const journalPage = 5;

export function localDate(now = new Date()) {
  return new Date(+now - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function makeEntry(date: string, text: string, source: JournalEntry['source']): JournalEntry {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date > localDate() || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) throw Error('Choose today or a valid past date.');
  if (!text.trim() || text.trim().length > 500) throw Error('Write a note of 1–500 characters.');
  return { id: crypto.randomUUID(), createdAt: Date.now(), date, text: text.trim(), source };
}

// Fixed vocabulary only. No titles, URLs, page text, goals, answers, labels or field values.
export function activitySummary(tools: string[]) {
  const kinds = new Set<string>();
  for (const tool of tools) {
    if (['type', 'select', 'attach'].includes(tool)) kinds.add('form work');
    if (['read', 'read_pages', 'screenshot'].includes(tool)) kinds.add('page review');
    if (['switch_tab', 'navigate', 'tabs', 'discard_tab'].includes(tool)) kinds.add('tab work');
  }
  return kinds.size ? 'Browser task with ' + [...kinds].join(', ') + '.' : 'Chat turn.';
}

export function recallJournal(entries: JournalEntry[], query: string, offset = 0) {
  const search = query.trim().toLowerCase().slice(0, 100);
  const matches = entries.filter(entry => entry.date.includes(search) || entry.text.toLowerCase().includes(search))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  return { entries: matches.slice(offset, offset + journalPage), count: matches.length };
}
