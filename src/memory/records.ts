export const memoryLimit = 500;

export interface Memory {
  id: string;
  text: string;
  source: 'user-command' | 'learned' | 'imported';
  evidenceCount?: number;
  createdAt: number;
  updatedAt: number;
  scope: 'local' | 'chat';
  revision: number;
}

function normalize(text: string) {
  if (typeof text !== 'string' || !text.trim() || text.trim().length > memoryLimit) {
    throw new Error(`Enter a memory of 1–${memoryLimit} characters.`);
  }
  return text.trim();
}

export function createMemory(text: string): Memory {
  const now = Date.now();
  return {
    id: crypto.randomUUID(), text: normalize(text), source: 'user-command',
    createdAt: now, updatedAt: now, scope: 'local', revision: 1,
  };
}

export function reviseMemory(current: Memory, text: string, share: boolean): Memory {
  return {
    ...current, text: normalize(text), scope: share === true ? 'chat' : 'local',
    updatedAt: Date.now(), revision: current.revision + 1,
  };
}

const generic = new Set('the and for are you your what how who can tell about please remember with this that have use prefer like'.split(' '));

function keywords(text: string) {
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(tokens.filter((word) => word.length >= 3 && !generic.has(word)));
}

export function selectMemories(records: Memory[], query: string): string[] {
  const terms = keywords(query);
  if (!terms.size) return [];
  return records
    .filter((record) => record.scope === 'chat' && (record.source === 'user-command' || record.source === 'learned')
      && typeof record.text === 'string' && record.text.length <= memoryLimit)
    .map((record) => ({
      record, score: [...keywords(record.text)].filter((word) => terms.has(word)).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.record.updatedAt - a.record.updatedAt)
    .slice(0, 3)
    .map(({ record }) => record.text);
}

// Short habits apply to every request, so they need no keyword match. Only records the user chose to share.
export function sharedPreferences(records: Memory[]): string[] {
  return records.filter(record => record.scope === 'chat' && (record.source === 'imported' || record.source === 'learned') &&
    typeof record.text === 'string' && record.text.length <= 200)
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 25).map(record => record.text);
}
