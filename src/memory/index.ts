import { createMemory, reviseMemory, selectMemories, sharedPreferences, statedFact, type Memory } from './records.ts';
import { readDocuments } from '../documents/retry';
import { profileContext, profileGrant, resumeFill, wantsProfile } from '../documents/profile';
import { listDocuments, documentExcerpts, documentParts } from '../documents';
import { resumeMode, resumeText, wantsResumeText } from '../documents/resume';
import { getPolicy, learnIfAllowed, withLearningLock, type LearningScope } from '../settings/learning';
import { permits, type Source } from './policy';
import { candidates, signalKey, signals } from './preferences';
import { activitySummary, journalLimit, localDate, makeEntry, recallJournal, type JournalEntry } from './journal';
import { importSources, type ImportSource } from './import-prompt';
import { knowledge } from './storage';

export { memoryLimit, type Memory } from './records.ts';

export function remember(text: string, source: Source) {
  return withLearningLock(async () => {
    if (!permits(await getPolicy(), source)) return false;
    const db = await knowledge();
    try {
      await db.add('memories', createMemory(text));
      return true;
    } finally { db.close(); }
  });
}

type Cue = ReturnType<typeof signals>;
export type Review = { epoch?: string; cues?: Cue[] };
export interface Turn {
  source: LearningScope;
  goal: string;
  destination: string;
  tools: string[];
  newTab?: string;
}

// Only the worker calls this with a completed user turn. Suggestions, deduplication,
// suppression and optional activity are committed together. Never mine History.
export function reviewTurn(turn: Turn, previous?: Review) {
  return learnIfAllowed(turn.source, turn.destination, async policy => {
    if (turn.newTab && !permits(policy, { ...turn.source, url: turn.newTab })) return;
    const epoch = policy.revision;
    const cues = policy.preferences && previous?.epoch === epoch ? [...previous.cues ?? []] : [];
    const notes: Memory[] = [];
    const fact = policy.facts && statedFact(turn.goal);
    if (fact) notes.push({ ...createMemory(fact), source: 'chat-fact' });
    if (policy.preferences) {
      cues.push(signals(turn.goal));
      if (cues.length >= policy.interval) {
        for (const { note, count } of candidates(cues, policy.interval)) {
          notes.push({ ...createMemory(note), category: 'PREFERENCES', source: 'learned',
            evidenceCount: count, evidenceTurns: policy.interval });
        }
        cues.length = 0;
      }
    }
    const activity = policy.journal ? makeEntry(localDate(), activitySummary(turn.tools), 'activity') : undefined;
    const learned = await storeSuggestions(notes, activity);
    return { learned, epoch, cues };
  });
}

// Opening the named destination is itself the evidence. A transfer can end
// the original waiter before a reply, so commit this independently of History.
export function reviewNewTab(source: LearningScope | undefined, from: string, target: string) {
  return learnIfAllowed(source, target, async policy => {
    if (!policy.navigation || !source || !permits(policy, { ...source, url: from })) return;
    await storeSuggestions([{ ...createMemory('Prefer opening links in new tabs.'), source: 'navigation', category: 'PREFERENCES' }]);
  });
}

async function storeSuggestions(notes: Memory[], activity?: JournalEntry) {
  let learned = 0;
  if (notes.length || activity) {
    const db = await knowledge();
    try {
      const tx = db.transaction(['memories', 'muted', 'journal'], 'readwrite');
      const store = tx.objectStore('memories');
      const known = notes.length ? await store.getAll() : [];
      for (const note of notes) {
        const signal = signalKey(note.text);
        if (!signal || await tx.objectStore('muted').get(signal) ||
            known.some(item => item.signal === signal || signalKey(item.text) === signal ||
              item.text.toLowerCase() === note.text.toLowerCase())) continue;
        await store.add({ ...note, signal });
        known.push(note);
        learned++;
      }
      const journal = tx.objectStore('journal');
      if (activity && await journal.count() < journalLimit) {
        await journal.add(activity);
      }
      await tx.done;
    } finally { db.close(); }
  }
  return learned;
}

export async function listMemories(): Promise<Memory[]> {
  const db = await knowledge();
  try { return (await db.getAll('memories')).sort((a, b) => b.createdAt - a.createdAt); }
  finally { db.close(); }
}

export async function relevantMemories(query: string, labels: string[] = [], signal?: AbortSignal) {
  const form = resumeFill(query);
  const [records, excerpts, documents] = await readDocuments(() => Promise.all([
    listMemories(), form ? [] : documentExcerpts(query), form || wantsProfile(query) ? listDocuments() : [],
  ]), signal);
  const mode = resumeMode(query, documents);
  const resume = mode === 'text' && wantsResumeText(query)
    ? await readDocuments(() => resumeText(documents, documentParts), signal) : undefined;
  const preferences = sharedPreferences(records);
  const profile = profileContext(documents, query, labels);
  // A generic chat fact or a second, unreviewed text copy must not substitute
  // for missing, outdated or conflicting application evidence.
  const notes = form ? [] : selectMemories(records, query).filter(text => !preferences.includes(text));
  return { preferences, memories: [...new Set([...resume?.memories ?? [], ...profile, ...notes, ...excerpts])], mode,
    grant: resume?.grant ?? profileGrant(documents) };
}

export function importPreferences(items: string[], share: boolean, source?: ImportSource) {
  return withLearningLock(async () => {
    const policy = await getPolicy();
    if (policy.paused || (source && !permits(policy, { privateTab: false, url: importSources[source].url }))) {
      throw Error('Learning is paused or blocked for this source.');
    }
    return savePreferences(items, share);
  });
}

async function savePreferences(items: string[], share: boolean) {
  const records = items.map(text => ({ ...createMemory(text), category: 'PREFERENCES' as const, source: 'imported' as const, scope: share ? 'chat' as const : 'local' as const }));
  const db = await knowledge();
  try {
    const tx = db.transaction('memories', 'readwrite');
    const known = new Set((await tx.store.getAll()).map(item => item.text.toLowerCase()));
    const fresh = records.filter(record => !known.has(record.text.toLowerCase()) && known.add(record.text.toLowerCase()));
    await Promise.all([...fresh.map(record => tx.store.add(record)), tx.done]);
    return fresh.length;
  } finally { db.close(); }
}

// Check the displayed revision atomically so stale settings cannot restore deleted data or consent.
export async function updateMemory(record: Memory, edit: { text: string; share: boolean } | null) {
  const db = await knowledge();
  try {
    const tx = db.transaction(['memories', 'muted'], 'readwrite');
    const store = tx.objectStore('memories');
    const current = await store.get(record.id);
    if (!current || current.revision !== record.revision) throw Error('Memory changed. Reload settings.');
    const signal = current.signal ?? signalKey(current.text);
    if (signal && edit?.text.trim() !== current.text) await tx.objectStore('muted').put(true, signal);
    if (edit) await store.put(reviseMemory(current, edit.text, current.text === edit.text && edit.share));
    else await store.delete(record.id);
    await tx.done;
  } finally { db.close(); }
}

export async function searchJournal(query: string, offset: number) {
  const db = await knowledge();
  try { return recallJournal(await db.getAll('journal'), query, offset); }
  finally { db.close(); }
}

export function addJournalNote(date: string, text: string) {
  return withLearningLock(async () => {
    if ((await getPolicy()).paused) throw Error('Learning is paused. Resume to save a note.');
    const entry = makeEntry(date, text, 'user');
    const db = await knowledge();
    try {
      const tx = db.transaction('journal', 'readwrite');
      if (await tx.store.count() >= journalLimit) throw Error('Journal full. Delete a note before adding another.');
      await tx.store.add(entry);
      await tx.done;
    } finally { db.close(); }
  });
}

export async function deleteJournalNote(entry: JournalEntry) {
  const db = await knowledge();
  try { await db.delete('journal', entry.id); }
  finally { db.close(); }
}
