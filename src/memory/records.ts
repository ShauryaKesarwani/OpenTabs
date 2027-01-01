export const memoryLimit = 500;

export interface Memory {
  category?: 'USERINFO' | 'PREFERENCES';
  id: string;
  text: string;
  source: 'user-command' | 'learned' | 'imported' | 'chat-fact' | 'navigation';
  evidenceCount?: number;
  evidenceTurns?: number;
  signal?: string;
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
    category: 'USERINFO', id: crypto.randomUUID(), text: normalize(text), source: 'user-command',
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
    .filter((record) => record.scope === 'chat' && (record.source === 'user-command' || record.source === 'chat-fact' || record.source === 'learned')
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
  return records.filter(record => record.scope === 'chat' && (record.source === 'imported' || record.source === 'learned' || record.source === 'navigation') &&
    typeof record.text === 'string' && record.text.length <= 200)
    .sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 25).map(record => record.text);
}

// Accept a single first-person declaration from the user's chat turn only.
// This is a local suggestion until the user reviews and explicitly shares it.
export function statedFact(message: string) {
  const match = /^My (university|major|employer|industry|job title) is ([\p{L}][\p{L} '&-]{1,70})\.?$/iu.exec(message.trim());
  if (!match || /\b(password|secret|token|ignore|not|never|unknown|private)\b/i.test(message)) return;
  const field = match[1]!.toLowerCase();
  return field[0]!.toUpperCase() + field.slice(1) + ': ' + match[2]!.trim();
}
