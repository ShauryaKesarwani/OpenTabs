import { parseChord } from './keys.ts';
import { z } from './schema.ts';

const id = z.string().min(1).max(128);
const chord = z.string().min(1).max(40).refine(text => !!parseChord(text),
  'is not a key. Use names such as K, 5, Space, Enter, ArrowLeft or F2, joined with + to hold them together. Use type for text.');

// How much of a page the model asks for: words, words with controls, or controls with positions and styles.
export const readLevels = ['text', 'controls', 'layout'] as const;
export type ReadLevel = typeof readLevels[number];

export const pageAction = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('read'), level: z.enum(readLevels).optional(),
    query: z.string().trim().min(2).max(80).optional(), offset: z.int().min(0).max(200_000).optional(), keep: z.boolean().optional() }),
  z.strictObject({ tool: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
  z.strictObject({ tool: z.literal('type'), id, text: z.string().max(2000), submit: z.boolean().optional() }),
  z.strictObject({ tool: z.literal('click'), id }),
  // Positions run from 0 to 1000 across and down the visible page, so image scaling does not matter.
  z.strictObject({ tool: z.literal('click_at'), x: z.number().min(0).max(1000), y: z.number().min(0).max(1000),
    button: z.enum(['left', 'right']).optional() }),
  z.strictObject({ tool: z.literal('press'), keys: z.array(chord).min(1).max(20), id: id.optional() }),
  z.strictObject({ tool: z.literal('select'), id, index: z.int().min(0).max(9999) }),
]);

export type PageAction = z.infer<typeof pageAction>;

// Worker-only requests. They never reach the model's tool list.
export const describeTarget = z.strictObject({ tool: z.literal('describe'), id,
  preview: z.enum(['click', 'type', 'select', 'press']).optional() });
export const describePoint = z.strictObject({ tool: z.literal('describe-point'), x: z.number().min(0).max(1000), y: z.number().min(0).max(1000),
  preview: z.boolean().optional() });
export const observePage = z.strictObject({ tool: z.literal('observe'), detail: z.enum(['light', 'balanced', 'full']), level: z.enum(readLevels).optional() });
export const settlePage = z.strictObject({ tool: z.literal('settle') });
