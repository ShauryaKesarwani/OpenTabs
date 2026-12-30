import { createMemory, reviseMemory, selectMemories, sharedPreferences, type Memory } from './records.ts';
import { readDocuments } from '../documents/retry';
import { profileContext, wantsProfile } from '../documents/profile';
import { listDocuments, documentExcerpts } from '../documents';

export { memoryLimit, type Memory } from './records.ts';

// Resolve writes only after commit, including when the background worker is short-lived.
function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (value: T) => void) => void) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('opentabs-memory', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('memories', { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('memories', mode);
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error ?? new Error('Memory changed. Reload settings.'));
        run(tx.objectStore('memories'), (value) => { result = value; });
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export async function remember(text: string): Promise<void> {
  const record = createMemory(text);
  await transact<void>('readwrite', (store) => store.add(record));
}

export function learnNote(text: string, source: 'chat-fact' | 'learned' | 'navigation', evidenceCount?: number) {
  const record: Memory = {
    ...createMemory(text), category: source === 'chat-fact' ? 'USERINFO' : 'PREFERENCES', source, evidenceCount,
  };
  return transact<boolean>('readwrite', (store, done) => {
    const request = store.getAll();
    request.onsuccess = () => {
      if ((request.result as Memory[]).some(item => item.text.toLowerCase() === text.toLowerCase())) return done(false);
      store.add(record);
      done(true);
    };
  });
}

export function listMemories(): Promise<Memory[]> {
  return transact<Memory[]>('readonly', (store, done) => {
    const request = store.getAll();
    request.onsuccess = () => done((request.result as Memory[]).sort((a, b) => b.createdAt - a.createdAt));
  });
}

export async function relevantMemories(query: string, labels: string[] = [], signal?: AbortSignal): Promise<{ preferences: string[]; memories: string[] }> {
  const [records, excerpts, profile] = await readDocuments(() => Promise.all([
    listMemories(), documentExcerpts(query),
    wantsProfile(query) ? listDocuments().then(items => profileContext(items, query, labels)) : [],
  ]), signal);
  const preferences = sharedPreferences(records);
  return { preferences, memories: [...profile, ...selectMemories(records, query).filter(text => !preferences.includes(text)), ...excerpts] };
}

export async function importPreferences(items: string[], share: boolean) {
  const records = items.map(text => ({ ...createMemory(text), category: 'PREFERENCES' as const, source: 'imported' as const, scope: share ? 'chat' as const : 'local' as const }));
  return transact<number>('readwrite', (store, done) => {
    const request = store.getAll();
    request.onsuccess = () => {
      const known = new Set((request.result as Memory[]).map(item => item.text.toLowerCase()));
      const fresh = records.filter(record => !known.has(record.text.toLowerCase()) && known.add(record.text.toLowerCase()));
      for (const record of fresh) store.add(record);
      done(fresh.length);
    };
  });
}

// Check the displayed revision atomically so stale settings cannot restore deleted data or consent.
export async function updateMemory(record: Memory, edit: { text: string; share: boolean } | null) {
  const next = edit && reviseMemory(record, edit.text, edit.share);
  await transact<void>('readwrite', (store) => {
    const request = store.get(record.id);
    request.onsuccess = () => {
      if (request.result?.revision !== record.revision) store.transaction.abort();
      else if (next) store.put(next);
      else store.delete(record.id);
    };
  });
}
