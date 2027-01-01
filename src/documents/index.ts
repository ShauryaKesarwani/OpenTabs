import { openDB, type DBSchema } from 'idb';
import { decodeDocumentBackup, encodeDocumentBackup, type BackupEntry, type BackupMetadata } from './backup';
import { profileFacts } from './profile';
import { chunks, keywords, rankExcerpts } from './search';
import { fingerprint, MAX_DOCUMENT_BYTES, MAX_DOCUMENT_TEXT } from './source';

export interface DocumentInfo {
  id: string;
  name: string;
  size: number;
  type: string;
  createdAt: number;
  mode: 'copy' | 'reference' | 'text';
  share: boolean;
  sharingRevision?: string;
  location?: string;
  hasText: boolean;
  linked: boolean;
  USERINFO?: ReturnType<typeof profileFacts>;
}

interface Options {
  resume?: boolean;
  mode: DocumentInfo['mode'];
  text: string;
  handle?: FileSystemFileHandle;
  location?: string;
}

interface Source {
  digest: string;
  copy?: File;
  handle?: FileSystemFileHandle;
}

interface Library extends DBSchema {
  documents: { key: string; value: DocumentInfo };
  sources: { key: string; value: Source };
  excerpts: { key: string; value: string[] };
  search: { key: string; value: { terms: string[] }; indexes: { term: string } };
}

const stores = ['documents', 'sources', 'excerpts', 'search'] as const;

function indexTerms(parts: string[]) {
  return { terms: [...keywords(parts.join(' '))] };
}

function connect() {
  return openDB<Library>('opentabs-documents', 2, {
    async upgrade(db, previous, _version, tx) {
      if (previous === 0) {
        db.createObjectStore('documents');
        db.createObjectStore('sources');
        db.createObjectStore('excerpts');
      }
      const search = db.createObjectStore('search');
      search.createIndex('term', 'terms', { multiEntry: true });
      if (previous === 1) {
        for (const item of await tx.objectStore('documents').getAll()) {
          if (!item.share || !item.hasText) continue;
          const parts = await tx.objectStore('excerpts').get(item.id);
          if (parts) await search.put(indexTerms(parts), item.id);
        }
      }
    },
  });
}

let connection: ReturnType<typeof connect> | undefined;
function database() {
  return connection ??= connect().catch((error) => {
    connection = undefined;
    throw error;
  });
}

export async function saveDocument(file: File, options: Options): Promise<void> {
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error('Choose a file of 20 MiB or less.');
  const { mode, location } = options;
  const handle = mode === 'reference' ? options.handle : undefined;
  if (mode !== 'reference' && options.text.length > MAX_DOCUMENT_TEXT) throw Error('Text exceeds 200,000 characters.');
  const text = mode === 'reference' ? [] : chunks(options.text);
  if (mode === 'text' && !text.length) throw Error('Extract text before saving.');
  const id = crypto.randomUUID();
  const info: DocumentInfo = {
    id, name: file.name, size: file.size, type: file.type, createdAt: Date.now(),
    ...(options.resume && text.length && { USERINFO: profileFacts(options.text) }),
    mode, share: false, location, hasText: text.length > 0, linked: !!handle,
  };
  const bytes = await file.arrayBuffer();
  const source: Source = { digest: await fingerprint(bytes), handle };
  if (mode === 'copy') {
    source.copy = new File([bytes], file.name, { type: file.type, lastModified: file.lastModified });
  }

  const tx = (await database()).transaction(stores, 'readwrite');
  await Promise.all([
    tx.objectStore('sources').add(source, id),
    tx.objectStore('documents').add(info, id),
    text.length ? tx.objectStore('excerpts').add(text, id) : undefined,
    tx.done,
  ]);
}

export async function listDocuments(): Promise<DocumentInfo[]> {
  const records = await (await database()).getAll('documents');
  return records.sort((a, b) => b.createdAt - a.createdAt);
}

async function lookup(id: string) {
  const tx = (await database()).transaction(['documents', 'sources']);
  const [info, source] = await Promise.all([
    tx.objectStore('documents').get(id), tx.objectStore('sources').get(id),
  ]);
  if (!info || !source) throw new Error('Document not found.');
  return { info, source };
}

async function verify(file: File, info: DocumentInfo, source: Source) {
  if (file.name !== info.name || file.size !== info.size ||
      await fingerprint(await file.arrayBuffer()) !== source.digest) {
    throw new Error('The file has changed or does not match. Import it again.');
  }
}

export async function verifyReselection(id: string, file: File): Promise<void> {
  const { info, source } = await lookup(id);
  await verify(file, info, source);
}

export async function getDocumentFile(id: string): Promise<File> {
  const { info, source } = await lookup(id);
  if (source.copy) return source.copy;
  if (info.mode === 'text') throw new Error('Only extracted text was saved.');
  if (!source.handle) throw new Error('Reselect the original file.');
  const file = await source.handle.getFile().catch(() => {
    throw new Error('File access unavailable. Reselect the original file.');
  });
  await verify(file, info, source);
  return file;
}

export async function deleteDocument(id: string): Promise<void> {
  const tx = (await database()).transaction(stores, 'readwrite');
  const documents = tx.objectStore('documents');
  const removed = await documents.get(id);
  // An ambiguous set cannot silently turn an older resume into the chosen one.
  if (removed?.share && removed.USERINFO?.length) {
    for (const item of await documents.getAll()) {
      if (item.id === id || !item.share || !item.USERINFO?.length) continue;
      await documents.put({ ...item, share: false, sharingRevision: undefined }, item.id);
      await tx.objectStore('search').delete(item.id);
    }
  }
  await Promise.all([...stores.map((store) => tx.objectStore(store).delete(id)), tx.done]);
}

export async function setDocumentSharing(id: string, share: boolean): Promise<void> {
  const tx = (await database()).transaction(['documents', 'search', 'excerpts'], 'readwrite');
  const documents = tx.objectStore('documents');
  const info = await documents.get(id);
  if (!info) throw new Error('Document not found.');
  const parts = share && info.hasText ? await tx.objectStore('excerpts').get(id) : undefined;
  const search = tx.objectStore('search');
  await Promise.all([
    parts && !info.USERINFO ? search.put(indexTerms(parts), id) : search.delete(id),
    documents.put({ ...info, share: !!parts, sharingRevision: parts ? crypto.randomUUID() : undefined }, id), tx.done,
  ]);
}

export async function documentText(id: string) {
  const parts = await (await database()).get('excerpts', id);
  if (!parts) throw Error('No saved text for this document.');
  return parts.join('\n\n');
}

export async function documentParts(id: string) {
  return (await database()).get('excerpts', id);
}

export async function documentExcerpts(query: string): Promise<string[]> {
  const terms = new Set([...keywords(query)].slice(0, 40));
  if (!terms.size) return [];
  const tx = (await database()).transaction(['documents', 'excerpts', 'search']);
  const index = tx.objectStore('search').index('term');
  // Find candidate IDs before loading any text. Original files are never read here.
  const hits = await Promise.all([...terms].map((term) => index.getAllKeys(term)));
  const matches: ReturnType<typeof rankExcerpts> = [];
  for (const id of new Set(hits.flat())) {
    const info = await tx.objectStore('documents').get(id);
    if (info?.USERINFO || info?.share !== true || !info.hasText) continue;
    const parts = await tx.objectStore('excerpts').get(info.id);
    if (parts) matches.push(...rankExcerpts(terms, info.name, parts));
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, 3).map(({ text }) => text);
}

export async function getDocumentLibraryUsage() {
  const estimate = navigator.storage?.estimate?.().catch(() => undefined);
  const tx = (await database()).transaction(['documents', 'excerpts']);
  const [documents, excerpts] = await Promise.all([
    tx.objectStore('documents').getAll(), tx.objectStore('excerpts').getAll(), tx.done,
  ]);
  const encoder = new TextEncoder();
  const copyBytes = documents.reduce((sum, item) => sum + (item.mode === 'copy' ? item.size : 0), 0);
  const textBytes = excerpts.reduce((sum, parts) =>
    sum + parts.reduce((size, part) => size + encoder.encode(part).byteLength, 0), 0);
  return { copyBytes, textBytes, estimate: await estimate };
}

export async function exportDocumentBackup(): Promise<Blob> {
  const tx = (await database()).transaction(['documents', 'sources', 'excerpts']);
  const done = tx.done;
  void done.catch(() => {});
  const documents = await tx.objectStore('documents').getAll();
  const sources = tx.objectStore('sources');
  const excerpts = tx.objectStore('excerpts');
  const entries = await Promise.all(documents.map(async (info): Promise<BackupEntry> => {
    const [source, parts] = await Promise.all([sources.get(info.id), excerpts.get(info.id)]);
    if (!source || (info.hasText && !parts)) throw new Error('A saved document is missing data.');
    const base = { name: info.name, size: info.size, type: info.type, createdAt: info.createdAt, digest: source.digest };
    if (info.mode === 'reference') {
      return { metadata: { ...base, mode: 'reference', location: info.location } };
    }
    if (info.mode === 'text') {
      return { metadata: { ...base, mode: 'text', parts: parts ?? [] } };
    }
    if (!source.copy) throw new Error('A saved copy is missing its original file.');
    return {
      metadata: { ...base, mode: 'copy', lastModified: source.copy.lastModified, parts: parts ?? [] },
      copy: source.copy,
    };
  }));
  await done;
  return encodeDocumentBackup(entries);
}

function duplicateKey(info: Pick<DocumentInfo, 'name' | 'mode' | 'size' | 'type' | 'location'>, digest: string) {
  const location = info.mode === 'reference' ? info.location ?? '' : '';
  return JSON.stringify([info.name, info.mode, info.size, info.type, location, digest]);
}

async function applyDocumentBackup(entries: BackupEntry[]) {
  const tx = (await database()).transaction(stores, 'readwrite');
  const done = tx.done;
  // IDB may abort independently of a pending request, notably when the browser runs out of space.
  void done.catch(() => {});
  try {
    const documents = tx.objectStore('documents');
    const sources = tx.objectStore('sources');
    const excerpts = tx.objectStore('excerpts');
    const variants = new Map<string, string[][]>();
    const names = new Set(entries.map(({ metadata }) => metadata.name));

    // Compare and insert inside the same transaction so concurrent imports cannot both insert a duplicate.
    for (const info of await documents.getAll()) {
      if (!names.has(info.name)) continue;
      const source = await sources.get(info.id);
      if (!source || (info.mode === 'copy' && source.copy?.size !== info.size)) continue;
      const parts = await excerpts.get(info.id);
      if (info.hasText && !parts) continue;
      const key = duplicateKey(info, source.digest);
      const seen = variants.get(key) ?? [];
      seen.push(parts ?? []);
      variants.set(key, seen);
    }

    let added = 0;
    for (const { metadata, copy } of entries) {
      const { name, size, type, createdAt, mode, digest } = metadata;
      const location = metadata.mode === 'reference' ? metadata.location : undefined;
      const parts = 'parts' in metadata ? metadata.parts : [];
      const key = duplicateKey({ name, mode, size, type, location }, digest);
      const seen = variants.get(key) ?? [];
      if (seen.some(saved => saved.length === parts.length && saved.every((part, index) => part === parts[index]))) {
        continue;
      }

      const id = crypto.randomUUID();
      await documents.add({
        id, name, size, type, createdAt, mode, location, hasText: parts.length > 0, linked: false, share: false,
      }, id);
      await sources.add({ digest, copy }, id);
      if (parts.length) await excerpts.add(parts, id);
      seen.push(parts);
      variants.set(key, seen);
      added++;
    }
    await done;
    return { added, skipped: entries.length - added };
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // IndexedDB may already have aborted the transaction.
    }
    await done.catch(() => {});
    throw error;
  }
}

export async function prepareDocumentRestore(backup: Blob) {
  const entries = await decodeDocumentBackup(backup);
  const counts = { copy: 0, text: 0, reference: 0 } satisfies Record<BackupMetadata['mode'], number>;
  for (const { metadata } of entries) counts[metadata.mode]++;
  return { counts, apply: () => applyDocumentBackup(entries) };
}

export async function clearDocumentLibrary(): Promise<void> {
  const tx = (await database()).transaction(stores, 'readwrite');
  await Promise.all([...stores.map((store) => tx.objectStore(store).clear()), tx.done]);
}
