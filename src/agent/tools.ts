import { z } from '../protocol/schema.ts';
import { pageAction } from '../protocol/page-tools.ts';
import { parseArguments, repair, toolName, type Schema } from './call.ts';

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
  z.strictObject({ tool: z.literal('discard_tab'), query: z.string().trim().min(1).max(100) }),
  z.strictObject({ tool: z.literal('switch_tab'), tabId: z.int().positive() }),
  z.strictObject({ tool: z.literal('navigate'), url: webUrl, newTab: z.boolean().optional() }),
  z.strictObject({ tool: z.literal('read_pages'), links: z.array(z.string().trim().min(1).max(2048)).min(1).max(4),
    query: z.string().trim().min(2).max(80).optional() }),
  z.strictObject({ tool: z.literal('ask'), question: z.string().trim().min(1).max(400),
    choices: z.array(z.string().trim().min(1).max(80)).max(6).optional() }),
  z.strictObject({ tool: z.literal('todos'), items: z.array(z.string().trim().min(1).max(120)).max(8) }),
] as const;

export type Action = z.infer<typeof tools[number]>;

const descriptions: Record<Action['tool'], string> = {
  read: 'Read the page differently. Pick the lightest level that answers the need. query: only passages and controls about one thing. ' +
    'text: the words of the whole page, for gathering information; continue with offset. controls: every button, link and field of the whole page. ' +
    'layout: what is on screen with positions, sizes, colours and fonts. keep:true uses that level for the next pages of this task too.',
  scroll: 'Scroll most of one screen.', click: 'Click a listed element.',
  type: 'Replace the text of a textbox. submit:true also presses Enter.',
  press: 'Press keyboard keys. Without id they go to the page itself, for shortcuts, players and games. keys run in order, and + holds keys together: ' +
    '["K"], ["ArrowDown","ArrowDown","Enter"], ["Shift+N"], ["ArrowUp+Space"]. Use type to write text. Shortcuts of the browser itself do not work.',
  click_at: 'Click a position in the visible page: x and y from 0 to 1000 across and down. For canvas, games, maps and anything without a listed control.', select: 'Choose an option of a native select by index.',
  screenshot: 'See the visible page as an image: games, canvas, maps, charts, pictures and visual layout.', attach: 'Let the user attach a saved file.',
  wait: 'Wait only for something known to be loading.', tabs: 'Search other open tabs by title or site. Use nextOffset to page through results.',
  discard_tab: 'Unload one inactive tab only on request. Use a unique title or site phrase from the user. Ask for clarification if ambiguous. Never retry an uncertain discard.',
  switch_tab: 'Continue in another open tab.', navigate: 'Open a URL in this tab, or a new one with newTab:true.',
  read_pages: 'Read up to four pages at the same time in background tabs, then close them. links holds IDs of listed links or full URLs. query keeps only the passages about one thing.',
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

const byName = new Map(functions.map(({ function: f }) => [f.name as string, f.parameters as Schema]));

// Say what was wrong, so the model can correct the call instead of failing the task.
export function parseAction(name: string, args: string): Action {
  const known = toolName(name);
  const schema = tools.find(item => item.shape.tool.value === known);
  if (!schema) throw new Error(`there is no tool ${JSON.stringify(name.slice(0, 40))}. Tools: ${functions.map(f => f.function.name).join(', ')}`);
  let given;
  try { given = parseArguments(args); }
  catch { throw new Error(`the arguments of ${known} were not valid JSON`); }
  const argsForTool = known === 'discard_tab' ? given : repair(known, given, byName.get(known)!);
  const parsed = schema.safeParse({ ...argsForTool, tool: known });
  if (parsed.success) return parsed.data as Action;
  throw new Error(`${known}: ${parsed.error.issues.slice(0, 3).map(issue => `${issue.path.join('.') || 'arguments'} ${issue.message}`).join('; ')}`);
}

// Keep the list identical between steps so providers can cache it. IDs are checked in the page.
export function availableFunctions(observation: unknown, canCapture = false) {
  const page = (observation as { currentPage?: { uploads?: string[] } } | undefined)?.currentPage;
  return functions.filter(tool => tool.function.name === 'attach' ? !!page?.uploads?.length : tool.function.name !== 'screenshot' || canCapture);
}
