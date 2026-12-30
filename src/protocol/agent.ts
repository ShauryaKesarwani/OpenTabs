import { z } from './schema.ts';
import type { ContextUsage } from '../providers/usage';

const pageUrl = z.string().max(65536);
const task = { taskId: z.uuid(), documentKey: z.uuid(), pageUrl };
const provider = { baseUrl: z.string().max(2048), model: z.string().max(200) };
export const agentRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('agent-start'), ...task, browserMode: z.boolean(), reconnect: z.literal(true).optional(),
    // Spoken conversations go on listening on the next page.
    voice: z.literal(true).optional(),
    ...provider, chatId: z.uuid(),
    messages: z.array(z.strictObject({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(8000) }))
      .min(1).max(16).refine((items) => items.at(-1)?.role === 'user') }),
  z.strictObject({ type: z.literal('agent-next'), ...task, turn: z.uuid(), answer: z.string().max(1000).optional() }),
  z.strictObject({ type: z.literal('agent-stop'), ...task }),
  // The user went back to typing, so the next page must not listen.
  z.strictObject({ type: z.literal('agent-quiet'), ...task }),
  // A new document in the same tab picks up the task the worker is still running.
  z.strictObject({ type: z.literal('agent-attach'), ...task }),
  z.strictObject({ type: z.literal('agent-offer'), documentKey: z.uuid(), pageUrl, ...provider }),
  z.strictObject({ type: z.literal('agent-resume'), ...task, ...provider }),
  z.strictObject({ type: z.literal('agent-discard'), ...task }),
  z.strictObject({ type: z.literal('remember'), pageUrl, text: z.string().trim().min(1).max(500) }),
]);

type WithoutUrl<T> = T extends unknown ? Omit<T, 'pageUrl'> : never;
export type AgentRequest = WithoutUrl<z.infer<typeof agentRequest>>;
export type AgentStart = Extract<AgentRequest, { type: 'agent-start' }>;
export type Progress = {
  usage?: ContextUsage;
  turn: string;
  status: string;
  tool?: string;
  label?: string;
  todos: string[];
  prompt?: { kind: 'approval' | 'question' | 'attachment'; text: string; choices: string[]; destination?: string; automatic?: boolean; preview?: string;
    attachment?: { ticket: string; index: number; files: { id: string; label: string }[] } };
};
export type Offer = Pick<AgentStart, 'chatId' | 'messages'> & {
  taskId: string; goal: string; expires: number; running?: boolean; voice?: true; redirected?: boolean;
};
export type AgentReply = Progress | { text: string; usage?: ContextUsage; transferred?: boolean; notice?: string } | { error: string } | { offer: Offer | null };
