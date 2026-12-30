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
  z.strictObject({ tool: z.literal('wait'), ms: z.int().min(100).max(10000) }),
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

const descriptions: Record<Action['tool'], string> = {
  read: 'Read more of the current page than the observation shows. query finds passages and controls about one thing (cheapest). ' +
    'article is the main text, text and full page through everything with offset, forms and interactive list controls of the whole page.',
  scroll: 'Scroll most of one screen.', click: 'Click a listed element.',
  type: 'Replace the text of a textbox. submit:true also presses Enter.',
  press: 'Press one key on a listed element.', select: 'Choose an option of a native select by index.',
  screenshot: 'Request a user-reviewed screenshot for visual layouts.', attach: 'Let the user attach a saved file.',
  wait: 'Wait only for something known to be loading.', tabs: 'Search open tabs by title or site.',
  switch_tab: 'Continue in another open tab.', navigate: 'Open a URL in this tab, or a new one with newTab:true.',
  ask: 'Ask the user for a decision only they can make.', todos: 'Show remaining steps of a long task.',
};

// Providers reject or ignore the draft marker, and it costs tokens in every tool.
const parameters = ({ $schema, ...schema }: Record<string, unknown>) => schema;

export const functions = tools.map((schema) => {
  const { tool, ...args } = schema.shape;
  return { type: 'function', function: {
    name: tool.value, description: descriptions[tool.value], parameters: parameters(z.toJSONSchema(z.strictObject(args), { target: 'draft-7' })),
  } };
});

// Keep the list identical between steps so providers can cache it. IDs are checked in the page.
export function availableFunctions(observation: unknown) {
  const page = (observation as { currentPage?: { uploads?: string[] } } | undefined)?.currentPage;
  return functions.filter(tool => tool.function.name !== 'attach' || !!page?.uploads?.length);
}
