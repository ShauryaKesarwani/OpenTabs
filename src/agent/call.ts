// Models, small local ones especially, get names, types and nesting slightly wrong. Repair the form
// of a call here. The strict schemas and the page still decide whether it may run.
const names: Record<string, string> = {
  open: 'navigate', open_url: 'navigate', goto: 'navigate', go_to: 'navigate', visit: 'navigate', open_tab: 'navigate', new_tab: 'navigate',
  type_text: 'type', input: 'type', input_text: 'type', fill: 'type', click_element: 'click', tap: 'click',
  click_xy: 'click_at', click_coordinates: 'click_at', mouse_click: 'click_at', left_click: 'click_at',
  press_key: 'press', key: 'press', keypress: 'press', select_option: 'select',
  read_page: 'read', get_page: 'read', find: 'read', screen: 'screenshot', view_screen: 'screenshot', screen_view: 'screenshot',
  take_screenshot: 'screenshot', look: 'screenshot', list_tabs: 'tabs', open_pages: 'read_pages', fetch: 'read_pages', read_urls: 'read_pages', ask_user: 'ask', todo: 'todos',
};
const keys: Record<string, string[]> = {
  id: ['element_id', 'elementId', 'element', 'ref', 'target', 'uid'], text: ['value', 'input', 'content'],
  url: ['link', 'href', 'address'], newTab: ['new_tab', 'newtab'], tabId: ['tab_id', 'id'], index: ['option', 'option_index'],
  level: ['mode', 'detail'], query: ['find', 'search'], question: ['text', 'message', 'prompt'], choices: ['options'],
  links: ['urls', 'ids', 'pages'], items: ['todos', 'steps'], ms: ['milliseconds', 'duration'], key: ['name'], includeUnloaded: ['include_unloaded'],
};
const levels: Record<string, string> = { full: 'text', article: 'text', interactive: 'controls', forms: 'controls', viewport: 'controls', css: 'layout' };
const keyNames: Record<string, string> = { return: 'Enter', esc: 'Escape', ' ': 'Space', spacebar: 'Space', up: 'ArrowUp', down: 'ArrowDown',
  left: 'ArrowLeft', right: 'ArrowRight', pgdn: 'PageDown', pgup: 'PageUp', del: 'Delete' };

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
  // Dropping a modifier would press a different key from the one asked for.
  if (tool === 'press' && Object.entries(args).some(([key, value]) => value && /ctrl|alt|shift|meta|modifier/i.test(key))) {
    throw new Error('press sends one key without modifiers');
  }
  const point = args.coordinate ?? args.coordinates ?? args.position;
  if (tool === 'click_at' && Array.isArray(point)) [args.x, args.y] = point;
  const result: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(properties)) {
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
        (key === 'key' ? keyNames[wanted] : key === 'level' ? levels[wanted] : undefined) ?? value;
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
