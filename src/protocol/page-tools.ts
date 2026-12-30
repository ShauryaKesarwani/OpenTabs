import { z } from './schema.ts';

const id = z.string().min(1).max(128);
export const controlKey = z.enum(['Enter', 'Escape', 'Tab', 'Space', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight',
  'Home', 'End', 'PageUp', 'PageDown', 'Backspace', 'Delete']);

export const pageAction = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('read'),
    mode: z.enum(['viewport', 'text', 'full', 'article', 'interactive', 'forms']).optional(),
    offset: z.int().min(0).max(200_000).optional(), query: z.string().trim().min(2).max(80).optional() }),
  z.strictObject({ tool: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
  z.strictObject({ tool: z.literal('type'), id, text: z.string().max(2000), submit: z.boolean().optional() }),
  z.strictObject({ tool: z.literal('click'), id }),
  z.strictObject({ tool: z.literal('press'), id, key: controlKey }),
  z.strictObject({ tool: z.literal('select'), id, index: z.int().min(0).max(9999) }),
]);

export type PageAction = z.infer<typeof pageAction>;

// Worker-only requests. They never reach the model's tool list.
export const describeTarget = z.strictObject({ tool: z.literal('describe'), id,
  preview: z.enum(['click', 'type', 'select', 'press']).optional() });
export const observePage = z.strictObject({ tool: z.literal('observe'), detail: z.enum(['light', 'balanced', 'full']) });
export const settlePage = z.strictObject({ tool: z.literal('settle') });
