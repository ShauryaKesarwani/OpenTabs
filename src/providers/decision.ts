import { z } from '../protocol/schema.ts';
import { parseAction } from '../agent/tools.ts';
import type { Decision } from '../agent/loop';

export class DecisionError extends Error {
  readonly reason: string;
  constructor(reason: string, message: string) {
    super(message);
    this.reason = reason;
  }
}

const call = z.object({
  id: z.string().min(1).max(200).nullish(),
  function: z.object({
    name: z.string().max(50),
    arguments: z.union([z.string().max(8000), z.record(z.string(), z.unknown())]),
  }),
});

export function decodeDecision(data: unknown): Decision {
  const choice = z.object({ choices: z.array(z.object({
    finish_reason: z.string().nullish(), message: z.object({
      content: z.unknown().optional(), tool_calls: z.array(z.unknown()).nullish(), function_call: z.unknown().optional(),
    }),
  })) }).safeParse(data).data?.choices[0];
  if (!choice) throw new DecisionError('missing-choice', 'Provider returned HTTP 200 without a chat decision.');
  if (choice.finish_reason === 'length') throw new DecisionError('truncated', 'The provider cut off its answer. Check the model output limit.');
  const { message } = choice;
  // Only the first action can refer to this snapshot. Reobserve before any further decision.
  const first = message.tool_calls?.[0] ?? (message.function_call ? { function: message.function_call } : undefined);
  if (first) {
    const parsed = call.safeParse(first);
    if (!parsed.success) throw new DecisionError('invalid-call', 'The provider returned an incomplete tool call.');
    const { id, function: fn } = parsed.data;
    try {
      const args = typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments);
      if (args.length > 8000) throw Error();
      return { action: parseAction(fn.name, args), id: id ?? `call_${crypto.randomUUID()}` };
    } catch (error) {
      throw new DecisionError(error instanceof SyntaxError ? 'invalid-arguments-json' : 'invalid-tool-arguments',
        'The model returned an unsupported tool or invalid arguments. No action was dispatched for this step.');
    }
  }
  const text = typeof message.content === 'string' ? message.content : Array.isArray(message.content)
    ? message.content.filter(part => part?.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n') : '';
  if (!text.trim()) throw new DecisionError('empty-message', 'The provider returned neither text nor a tool call.');
  return { text: text.trim().slice(0, 8000) };
}
