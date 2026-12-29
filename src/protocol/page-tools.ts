import { z } from './schema.ts';

const id = z.string().min(1).max(128);
export const controlKey = z.enum(['Enter', 'Escape', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Space']);

export const pageAction = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('read'),
    mode: z.enum(['viewport', 'text', 'full', 'article', 'interactive', 'forms']).optional(),
    offset: z.int().min(0).max(200_000).optional() }),
  z.strictObject({ tool: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
  z.strictObject({ tool: z.literal('type'), id, text: z.string().max(2000) }),
  z.strictObject({ tool: z.literal('search'), id }),
  z.strictObject({ tool: z.literal('click'), id }),
  z.strictObject({ tool: z.literal('press'), id, key: controlKey }),
  z.strictObject({ tool: z.literal('select'), id, index: z.int().min(0).max(9999) }),
]);

export type PageAction = z.infer<typeof pageAction>;

export const describeTarget = z.strictObject({ tool: z.literal('describe'), id,
  preview: z.enum(['click', 'type', 'select', 'search', 'press']).optional(),
  reviewSearch: z.literal(true).optional(),
  expectedText: z.string().min(1).max(2000).optional() });
