export type Shortcut = { code: string; ctrl: boolean; alt: boolean; shift: boolean; meta: boolean; hold: boolean };

// Holding right Ctrl avoids clashing with typing and site shortcuts.
export const defaultShortcut: Shortcut = { code: 'ControlRight', ctrl: false, alt: false, shift: false, meta: false, hold: true };

const modifier = /^(?:Control|Alt|Shift|Meta|OS)(?:Left|Right)$/;
const names: Record<string, string> = { Control: 'Ctrl', Meta: 'Meta', OS: 'Meta' };

type Pressed = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>;

// A modifier alone is held. Anything else needs Ctrl, Alt or Meta, so it can never swallow normal typing.
export function shortcutFrom(event: Pressed): Shortcut | undefined {
  if (!event.code || event.code === 'Escape' || event.code === 'Tab') return;
  if (modifier.test(event.code)) return { ...defaultShortcut, code: event.code };
  if (!event.ctrlKey && !event.altKey && !event.metaKey && !/^F\d{1,2}$/.test(event.code)) return;
  return { code: event.code, ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey, hold: false };
}

export function readShortcut(value: unknown): Shortcut {
  if (!value || typeof value !== 'object' || !('code' in value) || typeof value.code !== 'string' || value.code.length > 30) return defaultShortcut;
  const flag = (key: string) => (value as Record<string, unknown>)[key] === true;
  return shortcutFrom({ code: value.code, ctrlKey: flag('ctrl'), altKey: flag('alt'), shiftKey: flag('shift'), metaKey: flag('meta') }) ?? defaultShortcut;
}

export function matchesShortcut(shortcut: Shortcut, event: Pressed) {
  if (event.code !== shortcut.code) return false;
  const own = shortcut.hold ? shortcut.code : '';
  return (own.startsWith('Control') || event.ctrlKey === shortcut.ctrl || event.ctrlKey === undefined) &&
    (own.startsWith('Alt') || !!event.altKey === shortcut.alt) && (own.startsWith('Shift') || !!event.shiftKey === shortcut.shift) &&
    (/^(?:Meta|OS)/.test(own) || !!event.metaKey === shortcut.meta);
}

export function shortcutLabel({ code, ctrl, alt, shift, meta, hold }: Shortcut) {
  if (hold) {
    const [, key, side] = /^(.*?)(Left|Right)$/.exec(code) ?? [];
    return `Hold ${side?.toLowerCase()} ${names[key!] ?? key}`;
  }
  return [ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', meta && 'Meta', code.replace(/^(?:Key|Digit)/, '')].filter(Boolean).join(' + ');
}

export const shortcutHint = (shortcut: Shortcut) => `${shortcut.hold ? '' : 'Press '}${shortcutLabel(shortcut)} to open`;
