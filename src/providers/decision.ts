import { z } from '../protocol/schema.ts';
import { parseAction } from '../agent/tools.ts';
import { writtenCalls } from '../agent/call.ts';
import type { Decision, Planned } from '../agent/loop';

export class DecisionError extends Error {
  readonly reason: string;
  // What the model should fix. Never shown to the user or logged.
  readonly detail: string;
  constructor(reason: string, message: string, detail = message) {
    super(message);
    this.reason = reason;
    this.detail = detail;
  }
}

const call = z.object({
  id: z.string().max(200).nullish(),
  function: z.object({
    name: z.string().max(50),
    arguments: z.union([z.string().max(8000), z.record(z.string(), z.unknown())]),
  }),
});

function decodeCall(value: unknown): Planned {
  const parsed = call.safeParse(value);
  if (!parsed.success) throw new DecisionError('invalid-call', 'The provider returned an incomplete tool call.');
  const { id, function: fn } = parsed.data;
  try {
    const args = typeof fn.arguments === 'string' ? fn.arguments || '{}' : JSON.stringify(fn.arguments);
    if (args.length > 8000) throw Error();
    return { action: parseAction(fn.name, args), id: id || `call_${crypto.randomUUID()}` };
  } catch (error) {
    throw new DecisionError('invalid-tool-arguments', 'The model kept sending tool calls OpenTabs could not read. Nothing was done for this step. ' +
      'Try again, or pick a model with better tool support.', error instanceof Error ? error.message.slice(0, 600) : undefined);
  }
}

export function decodeDecision(data: unknown): Decision {
  const choice = z.object({ choices: z.array(z.object({
    finish_reason: z.string().nullish(), message: z.object({
      content: z.unknown().optional(), tool_calls: z.array(z.unknown()).nullish(), function_call: z.unknown().optional(),
    }),
  })) }).safeParse(data).data?.choices[0];
  if (!choice) throw new DecisionError('missing-choice', 'Provider returned HTTP 200 without a chat decision.');
  if (choice.finish_reason === 'length') throw new DecisionError('truncated', 'The provider cut off its answer. Check the model output limit.');
  const { message } = choice;
  const content = (typeof message.content === 'string' ? message.content : Array.isArray(message.content)
    ? message.content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n') : '')
    .replace(/<think>[\s\S]*?<\/think>/g, '');
  const calls: unknown[] = message.tool_calls?.length ? message.tool_calls : message.function_call ? [{ function: message.function_call }] : writtenCalls(content);
  if (calls.length) {
    const [first, ...others] = calls;
    const planned = decodeCall(first);
    // Later calls are optional shortcuts. The controller rechecks each against a fresh page.
    const rest = [];
    for (const item of others.slice(0, 7)) {
      try { rest.push(decodeCall(item)); } catch { break; }
    }
    return { ...planned, ...(rest.length && { rest }) };
  }
  if (content.includes('<tool_call>')) throw new DecisionError('invalid-call', 'The model returned a tool call OpenTabs could not read.');
  if (!content.trim()) throw new DecisionError('empty-message', 'The provider returned neither text nor a tool call.');
  return { text: content.trim().slice(0, 8000) };
}
