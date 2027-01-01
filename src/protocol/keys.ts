// Key names shared by the tool schema, the approval check and the page. "Shift+N" and "ArrowUp+Space"
// are held together. A letter means its key, so "K" is the K key without Shift.
const modifiers = { Ctrl: ['Control', 'ControlLeft', 17], Alt: ['Alt', 'AltLeft', 18],
  Shift: ['Shift', 'ShiftLeft', 16], Meta: ['Meta', 'MetaLeft', 91] } as const;
type Modifier = keyof typeof modifiers;
const named: Record<string, number> = { Enter: 13, Escape: 27, Tab: 9, Space: 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40,
  Home: 36, End: 35, PageUp: 33, PageDown: 34, Insert: 45, Backspace: 8, Delete: 46,
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 112 + i])) };
const aliases: Record<string, string> = { return: 'Enter', esc: 'Escape', spacebar: 'Space', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft',
  right: 'ArrowRight', pgdn: 'PageDown', pgup: 'PageUp', del: 'Delete', ins: 'Insert', plus: '+', comma: ',', control: 'Ctrl', option: 'Alt',
  cmd: 'Meta', command: 'Meta', win: 'Meta', super: 'Meta' };
const canonical = new Map([...Object.keys(modifiers), ...Object.keys(named)].map(name => [name.toLowerCase(), name]));
// US layout: each physical key with its plain and shifted character.
const symbols: [string, string, string, number][] = [
  ...[...')!@#$%^&*('].map((shifted, digit): [string, string, string, number] => [String(digit), shifted, `Digit${digit}`, 48 + digit]),
  ['-', '_', 'Minus', 189], ['=', '+', 'Equal', 187], ['[', '{', 'BracketLeft', 219], [']', '}', 'BracketRight', 221],
  ['\\', '|', 'Backslash', 220], [';', ':', 'Semicolon', 186], ["'", '"', 'Quote', 222], [',', '<', 'Comma', 188],
  ['.', '>', 'Period', 190], ['/', '?', 'Slash', 191], ['`', '~', 'Backquote', 192],
];

function keyName(part: string) {
  if (part === ' ') return 'Space';
  const text = part.trim();
  if (/^[a-z]$/i.test(text)) return text.toUpperCase();
  if (symbols.some(([plain, shifted]) => text === plain || text === shifted)) return text;
  return aliases[text.toLowerCase()] ?? canonical.get(text.toLowerCase());
}

export type Chord = { modifiers: Modifier[]; keys: string[] };

export function parseChord(text: string): Chord | undefined {
  // The plus sign is both a key and the separator.
  const parts = text.trim() === '+' ? ['+'] : text.trim().endsWith('++') ? [...text.trim().slice(0, -2).split('+'), '+'] : text === ' ' ? [' '] : text.split('+');
  const names = parts.map(keyName);
  if (names.length > 4 || names.some(name => !name) || new Set(names).size !== names.length) return;
  const isModifier = (name: string): name is Modifier => name in modifiers;
  return { modifiers: (names as string[]).filter(isModifier), keys: (names as string[]).filter(name => !isModifier(name)) };
}

export const chordName = ({ modifiers: held, keys }: Chord) => [...held, ...keys].join('+');

// The one plain key a chord stands for, whose browser default is worth reproducing.
export const plainKey = ({ modifiers: held, keys }: Chord) => !held.length && keys.length === 1 ? keys[0] : undefined;

export type KeyPress = { key: string; code: string; keyCode: number; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean };

// The keys of a chord in the order a hand would press them.
export function keyPresses({ modifiers: held, keys }: Chord): KeyPress[] {
  const shifted = held.includes('Shift');
  const flags = (active: Modifier[]) => ({ ctrlKey: active.includes('Ctrl'), altKey: active.includes('Alt'),
    shiftKey: active.includes('Shift'), metaKey: active.includes('Meta') });
  return [
    ...held.map((name, index) => {
      const [key, code, keyCode] = modifiers[name];
      return { key, code, keyCode, ...flags(held.slice(0, index + 1)) };
    }),
    ...keys.map(name => {
      if (name in named) return { key: name === 'Space' ? ' ' : name, code: name, keyCode: named[name]!, ...flags(held) };
      const symbol = symbols.find(([plain, other]) => name === plain || name === other);
      if (!symbol) return { key: shifted ? name : name.toLowerCase(), code: `Key${name}`, keyCode: name.charCodeAt(0), ...flags(held) };
      const [plain, other, code, keyCode] = symbol;
      const shift = shifted || name === other;
      return { key: shift ? other : plain, code, keyCode, ...flags(held), shiftKey: shift };
    }),
  ];
}

// Characters a sequence would write, so spelling something out is judged like typing it.
export function writtenText(chords: Chord[]) {
  return chords.filter(chord => !chord.modifiers.some(name => name !== 'Shift')).flatMap(keyPresses)
    .map(press => press.key).filter(key => key.length === 1).join('');
}
