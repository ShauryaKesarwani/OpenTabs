import { chordName, parseChord } from '../protocol/keys.ts';

// Models, small local ones especially, get names, types and nesting slightly wrong. Repair the form
// of a call here. The strict schemas and the page still decide whether it may run.
const names: Record<string, string> = {
  open: 'navigate', open_url: 'navigate', goto: 'navigate', go_to: 'navigate', visit: 'navigate', open_tab: 'navigate', new_tab: 'navigate',
  type_text: 'type', input: 'type', input_text: 'type', fill: 'type', click_element: 'click', tap: 'click',
  click_xy: 'click_at', click_coordinates: 'click_at', mouse_click: 'click_at', left_click: 'click_at',
  press_key: 'press', press_keys: 'press', key: 'press', keys: 'press', keypress: 'press', hotkey: 'press', shortcut: 'press', select_option: 'select',
  read_page: 'read', get_page: 'read', find: 'read', screen: 'screenshot', view_screen: 'screenshot', screen_view: 'screenshot',
  take_screenshot: 'screenshot', look: 'screenshot', list_tabs: 'tabs', open_pages: 'read_pages', fetch: 'read_pages', read_urls: 'read_pages', ask_user: 'ask', todo: 'todos',
};
const keys: Record<string, string[]> = {
  id: ['element_id', 'elementId', 'element', 'ref', 'target', 'uid'], text: ['value', 'input', 'content'],
  url: ['link', 'href', 'address'], newTab: ['new_tab', 'newtab'], tabId: ['tab_id', 'id'], index: ['option', 'option_index'],
  level: ['mode', 'detail'], query: ['find', 'search'], question: ['text', 'message', 'prompt'], choices: ['options'],
  links: ['urls', 'ids', 'pages'], items: ['todos', 'steps'], ms: ['milliseconds', 'duration'], includeUnloaded: ['include_unloaded'],
};
const levels: Record<string, string> = { full: 'text', article: 'text', interactive: 'controls', forms: 'controls', viewport: 'controls', css: 'layout' };

// One key, a combination or a whole sequence, in whichever shape the model wrote it.
function pressedKeys(args: Record<string, unknown>) {
  const given = args.keys ?? args.key ?? args.sequence ?? args.combo ?? args.shortcut ?? args.name;
  if (given === undefined || given === null) return given;
  const list = Array.isArray(given) ? given.map(String) : parseChord(String(given)) ? [String(given)] : String(given).split(/[\s,]+/).filter(Boolean);
  const held = [args.modifiers ?? args.modifier ?? []].flat().map(String);
  for (const [key, value] of Object.entries(args)) {
    const name = /^(ctrl|control|alt|shift|meta)(?:_?key)?$/i.exec(key)?.[1];
    if (name && value && !/^false$/i.test(String(value))) held.push(name);
  }
  // Guessing which key of a sequence a modifier belongs to could press the wrong one.
  if (held.length && list.length > 1) throw new Error('press: write modifiers inside keys, such as ["Shift+N", "K"]');
  return list.map(item => {
    const text = [...held, item].join('+');
    const chord = parseChord(text);
    return chord ? chordName(chord) : text;
  });
}

export type Schema = { properties?: Record<string, { type?: string; enum?: string[]; maxLength?: number; maximum?: number; minimum?: number; maxItems?: number }> };

export const toolName = (name: string) => {
  const plain = name.trim().replace(/^(?:functions?|tools?|browser)[.:/]/i, '');
  return names[plain.toLowerCase()] ?? plain;
};

export function parseArguments(args: string): Record<string, unknown> {
  let value: unknown = args.trim() ? JSON.parse(args.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')) : {};
  if (typeof value === 'string') value = value.trim() ? JSON.parse(value) : {};
  if (Array.isArray(value) && value.length === 1) [value] = value;
  if (value === null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('arguments must be one JSON object');
  return value as Record<string, unknown>;
}

export function repair(tool: string, given: Record<string, unknown>, { properties = {} }: Schema) {
  const args = { ...given };
  const pressed = tool === 'press' ? pressedKeys(args) : undefined;
  const point = args.coordinate ?? args.coordinates ?? args.position;
  if (tool === 'click_at' && Array.isArray(point)) [args.x, args.y] = point;
  const result: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(properties)) {
    if (tool === 'press' && key === 'keys') { if (pressed) result.keys = pressed; continue; }
    let value = args[key] ?? keys[key]?.map(alias => alias in properties ? undefined : args[alias]).find(item => item !== undefined && item !== null);
    if (value === undefined || value === null) continue;
    if (schema.type === 'string' && (typeof value === 'number' || typeof value === 'boolean')) value = String(value);
    if ((schema.type === 'number' || schema.type === 'integer') && typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) value = Number(value);
    if (schema.type === 'integer' && typeof value === 'number') value = Math.round(value);
    if (schema.type === 'boolean' && typeof value === 'string' && /^(true|false)$/i.test(value)) value = value.toLowerCase() === 'true';
    if (schema.type === 'array' && typeof value === 'string') value = value.split(/\n|,\s*/).filter(Boolean);
    if (schema.type === 'array' && Array.isArray(value)) {
      value = value.map(item => item && typeof item === 'object' ? String(Object.values(item)[0]) : String(item)).slice(0, schema.maxItems);
    }
    if (schema.enum && typeof value === 'string') {
      const wanted = value.toLowerCase();
      value = schema.enum.find(item => item.toLowerCase() === wanted) ??
        (key === 'level' ? levels[wanted] : undefined) ?? value;
    }
    if (key === 'url' && typeof value === 'string' && /^(?:www\.)?[\w-]+(?:\.[\w-]+)+(?:[/?#]|$)/.test(value)) value = `https://${value}`;
    if (key === 'ms' && typeof value === 'number') value = Math.min(10_000, Math.max(100, value));
    result[key] = value;
  }
  return result;
}

// Some local servers leave the model's own tool syntax in the text instead of decoding it.
export function writtenCalls(content: string) {
  const calls: { function: { name: string; arguments: string } }[] = [];
  for (const [, body] of content.matchAll(/<tool_call>\s*([\s\S]*?)\s*(?:<\/tool_call>|$)/g)) {
    const tagged = /<function=([\w.]+)>([\s\S]*)/.exec(body!);
    if (tagged) {
      const args = Object.fromEntries([...tagged[2]!.matchAll(/<parameter=(\w+)>\s*([\s\S]*?)\s*<\/parameter>/g)].map(([, key, value]) => [key, value]));
      calls.push({ function: { name: tagged[1]!, arguments: JSON.stringify(args) } });
      continue;
    }
    try {
      const { name, arguments: args = {} } = JSON.parse(body!);
      if (typeof name === 'string') calls.push({ function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } });
    } catch { /* The caller reports the unreadable call. */ }
  }
  return calls;
}
