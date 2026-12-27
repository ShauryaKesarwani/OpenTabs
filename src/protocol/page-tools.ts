import { z } from './schema.ts';

const id = z.string().min(1).max(128);

export const pageAction = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('read') }),
  z.strictObject({ tool: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
  z.strictObject({ tool: z.literal('type'), id, text: z.string().max(2000) }),
  z.strictObject({ tool: z.literal('click'), id }),
]);

export type PageAction = z.infer<typeof pageAction>;

export const describeTarget = z.strictObject({ tool: z.literal('describe'), id });
