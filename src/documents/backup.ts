import { z } from 'zod';
import { validateFile } from '../memory/extract';
import { fingerprint, MAX_DOCUMENT_BYTES, MAX_DOCUMENT_TEXT } from './source';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const magic = encoder.encode('OPENTABS-DOCUMENTS\n');
const version = 1;
// A full set of Unicode text chunks can occupy over 1 MiB after JSON escaping.
const maxMetadataBytes = 2 * 1024 * 1024;
const copyText = z.array(z.string().min(1).max(600)).max(Math.ceil(MAX_DOCUMENT_TEXT / 300))
  .refine(parts => parts.reduce((length, part) => length + part.length, 0) <= MAX_DOCUMENT_TEXT);
const date = z.int().min(-8_640_000_000_000_000).max(8_640_000_000_000_000);
const name = z.string().min(1).max(255).regex(/^[^\x00-\x1f/\\\u202a-\u202e\u2066-\u2069]+$/u)
  .regex(/\.(pdf|png|jpe?g|webp|txt|md)$/iu);
const base = {
  name,
  size: z.int().min(1).max(MAX_DOCUMENT_BYTES),
  type: z.string().max(255).regex(/^[\x20-\x7e]*$/),
  createdAt: date.min(0),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
};
const record = z.discriminatedUnion('mode', [
  z.strictObject({ ...base, mode: z.literal('copy'), parts: copyText, lastModified: date }),
  z.strictObject({
    ...base, name: name.regex(/\.(pdf|txt|md)$/iu), mode: z.literal('text'),
    parts: copyText.refine(parts => parts.length > 0),
  }),
  z.strictObject({ ...base, mode: z.literal('reference'), location: z.string().optional() }),
]);

export type BackupMetadata = z.infer<typeof record>;

export interface BackupEntry {
  metadata: BackupMetadata;
  copy?: File;
}

function uint32(value: number) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

export function encodeDocumentBackup(entries: BackupEntry[]) {
  // Store original files as Blob parts, so exporting needs no base64 or full archive buffer.
  const parts: BlobPart[] = [magic, uint32(version), uint32(entries.length)];
  for (const { metadata, copy } of entries) {
    if (!record.safeParse(metadata).success ||
        (metadata.mode === 'copy' && copy?.size !== metadata.size)) {
      throw new Error('A saved document has invalid data and could not be backed up.');
    }
    const bytes = encoder.encode(JSON.stringify(metadata));
    if (bytes.length > maxMetadataBytes) throw new Error('A saved document has too much metadata to back up.');
    parts.push(uint32(bytes.length), bytes);
    if (copy) parts.push(copy);
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export async function decodeDocumentBackup(archive: Blob): Promise<BackupEntry[]> {
  let offset = 0;
  function take(length: number) {
    if (length > archive.size - offset) throw new Error('The backup is incomplete.');
    const part = archive.slice(offset, offset + length);
    offset += length;
    return part;
  }

  const header = new Uint8Array(await archive.slice(0, magic.length).arrayBuffer());
  if (header.length !== magic.length || !header.every((byte, index) => byte === magic[index])) {
    throw new Error('Choose an OpenTabs document backup.');
  }
  offset = magic.length;
  const fields = new DataView(await take(8).arrayBuffer());
  if (fields.getUint32(0) !== version) throw new Error('This document backup version is unsupported.');
  const count = fields.getUint32(4);
  if (count > Math.floor((archive.size - offset) / 5)) throw new Error('The backup is incomplete.');

  const entries: BackupEntry[] = [];
  for (let index = 0; index < count; index++) {
    const length = new DataView(await take(4).arrayBuffer()).getUint32(0);
    const invalidMetadata = `Document ${index + 1} has invalid backup metadata.`;
    if (!length || length > maxMetadataBytes) throw new Error(invalidMetadata);
    const bytes = await take(length).arrayBuffer();
    let raw: unknown;
    try {
      raw = JSON.parse(decoder.decode(bytes));
    } catch {
      throw new Error(invalidMetadata);
    }
    const parsed = record.safeParse(raw);
    if (!parsed.success) throw new Error(invalidMetadata);
    const metadata = parsed.data;
    if (metadata.mode !== 'copy') {
      entries.push({ metadata });
      continue;
    }

    const payload = await take(metadata.size).arrayBuffer();
    if (await fingerprint(payload) !== metadata.digest) {
      throw new Error(`Document ${index + 1} does not match its saved fingerprint.`);
    }
    const copy = new File([payload], metadata.name, { type: metadata.type, lastModified: metadata.lastModified });
    await validateFile(copy);
    entries.push({ metadata, copy });
  }

  if (offset !== archive.size) throw new Error('The backup has unexpected trailing data.');
  return entries;
}
