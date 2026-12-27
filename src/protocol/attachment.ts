import { z } from './schema';

export const openDocuments = z.strictObject({ type: z.literal('open-documents'), ticket: z.uuid().optional() });
export const attachmentRequest = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('attachment-targets'), ticket: z.uuid() }),
  z.strictObject({ type: z.literal('attach-once'), ticket: z.uuid(), index: z.int().min(0).max(9),
    name: z.string().min(1).max(255), mime: z.string().max(150),
    bytes: z.string().min(1).max(28_000_000) }),
]);
export const destinations = z.object({
  origin: z.string().max(2048), labels: z.array(z.string().max(120)).max(10),
});
