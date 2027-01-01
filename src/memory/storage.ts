import { openDB, type DBSchema } from 'idb';
import type { JournalEntry } from './journal';
import type { Memory } from './records';

interface Knowledge extends DBSchema {
  memories: { key: string; value: Memory };
  journal: { key: string; value: JournalEntry };
  muted: { key: string; value: true };
}

export function knowledge() {
  return openDB<Knowledge>('opentabs-memory', 2, {
    upgrade(db, previous) {
      if (!previous) db.createObjectStore('memories', { keyPath: 'id' });
      db.createObjectStore('journal', { keyPath: 'id' });
      db.createObjectStore('muted');
    },
  });
}
