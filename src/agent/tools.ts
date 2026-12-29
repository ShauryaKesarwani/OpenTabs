import { z } from '../protocol/schema.ts';
import { pageAction } from '../protocol/page-tools.ts';

const webUrl = z.string().max(2048).refine((value) => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
});

const tools = [
  ...pageAction.options,
  z.strictObject({ tool: z.literal('screenshot') }),
  z.strictObject({ tool: z.literal('attach'), label: z.string().trim().min(1).max(120) }),
  z.strictObject({ tool: z.literal('wait'), ms: z.int().min(100).max(5000) }),
  z.strictObject({ tool: z.literal('tabs'), query: z.string().max(100).optional(),
    offset: z.int().nonnegative().optional(), includeUnloaded: z.boolean().optional() }),
  z.strictObject({ tool: z.literal('switch_tab'), tabId: z.int().positive() }),
  z.strictObject({ tool: z.literal('navigate'), url: webUrl, newTab: z.boolean() }),
  z.strictObject({ tool: z.literal('ask'), question: z.string().trim().min(1).max(400),
    choices: z.array(z.string().trim().min(1).max(80)).max(6) }),
  z.strictObject({ tool: z.literal('todos'), items: z.array(z.string().trim().min(1).max(120)).max(8) }),
] as const;

export type Action = z.infer<typeof tools[number]>;

export function parseAction(name: string, args: string): Action {
  const schema = tools.find((item) => item.shape.tool.value === name);
  const params: unknown = JSON.parse(args);
  if (!schema || !params || typeof params !== 'object' || Array.isArray(params) || 'tool' in params) {
    throw new Error('Invalid tool call');
  }
  return schema.parse({ ...params, tool: name }) as Action;
}

export const functions = tools.map((schema) => {
  const { tool, ...args } = schema.shape;
  return { type: 'function', function: {
    name: tool.value, parameters: z.toJSONSchema(z.strictObject(args), { target: 'draft-7' }),
  } };
});

// Advertise only operations with compatible targets in the current snapshot.
// The executor still checks every decision against the live document.
export function availableFunctions(observation: unknown) {
  const page = (observation as { currentPage?: {
    elements?: { id: string; role: string; searchReady?: boolean; search?: boolean; filled?: boolean; combo?: boolean }[];
    uploads?: string[];
  } } | undefined)?.currentPage;
  const elements = page?.elements ?? [];
  const targets = new Map([
    ['click', elements.filter(e => e.role === 'button' || (e.role === 'textbox' && e.combo))],
    ['press', elements.filter(e => e.role === 'button' || e.role === 'textbox')],
    ['type', elements.filter(e => e.role === 'textbox')],
    ['select', elements.filter(e => e.role === 'select')],
    ['search', elements.filter(e => e.searchReady || (e.search && e.filled))],
  ]);
  return functions.flatMap(tool => {
    const fn = tool.function;
    if (fn.name === 'attach' && !page?.uploads?.length) return [];
    const choices = targets.get(fn.name);
    if (!choices) return [tool];
    if (!choices.length) return [];
    const parameters = fn.parameters;
    return [{ ...tool, function: { ...fn, parameters: { ...parameters,
      properties: { ...parameters.properties, id: { type: 'string' as const, enum: choices.map(e => e.id) } },
    } } }];
  });
}
