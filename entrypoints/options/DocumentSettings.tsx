import { useCallback, useEffect, useRef, useState } from 'react';
import { Attachment } from './Attachment';
import {
  clearDocumentLibrary, deleteDocument, documentText, exportDocumentBackup, getDocumentFile,
  getDocumentLibraryUsage, listDocuments, prepareDocumentRestore, setDocumentSharing, verifyReselection,
  type DocumentInfo,
} from '../../src/documents';
import { DocumentPreview, fileDetails, type Selection } from './DocumentPreview';

const accept = {
  'application/pdf': ['.pdf'], 'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'], 'text/plain': ['.txt'], 'text/markdown': ['.md'],
};
const extensions = Object.values(accept).flat().join(',');
type PickerWindow = Window & {
  showOpenFilePicker?: (options: {
    multiple: boolean;
    types: { accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle[]>;
};

function DocumentImport({ refresh }: { refresh: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [queue, setQueue] = useState<Selection[]>([]);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState('');
  const [fallback, setFallback] = useState(false);

  function add(files: FileList | null) {
    if (!files?.length) return;
    setQueue(Array.from(files, (file) => ({ file })));
    setStatus('');
  }

  async function choose() {
    const picker = window as PickerWindow;
    setStatus('');
    if (!picker.showOpenFilePicker || fallback) {
      input.current?.click();
      return;
    }
    try {
      const handles = await picker.showOpenFilePicker({ multiple: true, types: [{ accept }] });
      const items = await Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })));
      setQueue(items);
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
      setFallback(true);
      setStatus('Cannot link files here. Use Add files again to select without links.');
    }
  }

  return <>
    <div className={`flex flex-wrap items-center gap-3 rounded-md border border-dashed p-3 text-sm ${
      dragging ? 'border-current bg-slate-400/20' : 'border-slate-400'}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = queue.length ? 'none' : 'copy';
        setDragging(!queue.length);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!queue.length) add(event.dataTransfer.files);
      }}>
      <input hidden ref={input} type="file" multiple accept={extensions} onChange={(event) => {
        add(event.currentTarget.files);
        event.currentTarget.value = '';
      }} />
      <button className="primary"
        disabled={!!queue.length} onClick={() => void choose()}>Add files</button>
      <span>{queue.length ? 'Review your selection below.' : 'Or drop PDF, PNG, JPEG, WebP, TXT or MD files here.'}</span>
    </div>
    <p className="text-sm">Up to 20 MiB per file. Text extraction supports TXT, MD and PDFs up to 100 pages.
      Text over 200,000 characters is rejected, never shortened. No OCR for images or scans.</p>
    {status && <p role="status" className="text-sm">{status}</p>}
    {queue[0] && <DocumentPreview key={queue.length} selection={queue[0]} remaining={queue.length}
      onCancel={() => setQueue([])}
      onFinish={(saved) => {
        setQueue(queue.slice(1));
        setStatus(saved ? 'Document saved locally.' : '');
        if (saved) refresh();
      }} />}
  </>;
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

type Usage = Awaited<ReturnType<typeof getDocumentLibraryUsage>>;
type Restore = Awaited<ReturnType<typeof prepareDocumentRestore>>;

function sizeLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)) - 1);
  return `${(bytes / 1024 ** (index + 1)).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${units[index]}`;
}

function DocumentRecovery({ hasDocuments, refresh, usage }: {
  hasDocuments: boolean; refresh: () => void; usage: Usage | null | undefined;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [restore, setRestore] = useState<Restore>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setStatus('Working…');
    try {
      setStatus(await action());
    } catch (reason) {
      setStatus(reason instanceof DOMException && reason.name === 'QuotaExceededError'
        ? 'Browser storage is full. Free up space and try again.'
        : reason instanceof Error ? reason.message : 'Could not complete this action.');
    } finally {
      setBusy(false);
    }
  }

  const estimate = usage?.estimate;
  return <fieldset className="min-w-0 space-y-2 rounded-md border border-slate-400 p-3 text-sm" disabled={busy}>
    <legend className="px-1 font-semibold">Library backup and recovery</legend>
    <p>{usage ? `Saved originals ${sizeLabel(usage.copyBytes)} · Saved text ${sizeLabel(usage.textBytes)}`
      : usage === null ? 'Library usage is unavailable.' : 'Checking library usage…'}</p>
    {usage && <p>{estimate?.usage !== undefined && estimate.quota !== undefined
      ? `Browser estimate for this extension: ${sizeLabel(estimate.usage)} used of ${sizeLabel(estimate.quota)}.`
      : 'This browser did not report a storage quota.'}</p>}
    <p>A backup includes saved copies, extracted text and reference details. Keep it somewhere private.</p>
    <div className="flex flex-wrap items-center gap-3">
      <button className="underline" disabled={!hasDocuments} onClick={() => void run(async () => {
        const archive = await exportDocumentBackup();
        const date = new Date().toISOString().slice(0, 10);
        download(archive, `opentabs-documents-${date}.opentabs`);
        return 'Backup download requested.';
      })}>Download library backup</button>
      <input hidden ref={picker} type="file" accept=".opentabs" aria-label="Document backup file" onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void run(async () => {
          setRestore(undefined);
          setRestore(await prepareDocumentRestore(file));
          return '';
        });
      }} />
      <button className="underline" onClick={() => picker.current?.click()}>Choose backup to restore</button>
      <button className="underline" disabled={!hasDocuments} onClick={() => {
        if (!window.confirm('Permanently clear every document, saved copy and excerpt from this library? Keep a backup if you may need to recover them.')) {
          return;
        }
        void run(async () => {
          await clearDocumentLibrary();
          refresh();
          return 'Document library cleared.';
        });
      }}>Clear library</button>
    </div>
    {restore && <div className="space-y-2 rounded-md border border-slate-400 p-3">
      <p>Saved copies {restore.counts.copy} · Text-only documents {restore.counts.text} · References {restore.counts.reference}</p>
      <p>Identical entries are skipped. Changed versions are added alongside existing documents.
        Restored documents are private, and references need the original file to be reselected.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="primary" onClick={() => void run(async () => {
          const result = await restore.apply();
          setRestore(undefined);
          refresh();
          return `Restored ${result.added}. Skipped ${result.skipped} identical entries.`;
        })}>Restore documents</button>
        <button className="underline" onClick={() => {
          setRestore(undefined);
          setStatus('');
        }}>Cancel restore</button>
      </div>
    </div>}
    {status && <p role="status">{status}</p>}
  </fieldset>;
}

function DocumentRow({ item, refresh }: { item: DocumentInfo; refresh: () => void }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const reference = item.mode === 'reference';
  const storage = reference ? (item.linked ? 'Linked reference' : 'Reference · reselect to verify')
    : item.mode === 'text' ? 'Text only' : item.hasText ? 'Copy with text' : 'Copy';

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true);
    setStatus('');
    try {
      await action();
      setStatus(success);
      refresh();
    } catch (reason) {
      setStatus(reason instanceof Error ? reason.message : 'Could not complete this action. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <li className="memory">
    <fieldset disabled={busy} className="min-w-0 space-y-2 wrap-anywhere text-sm">
      <legend className="text-base font-medium"><bdi>{item.name}</bdi></legend>
      <p>{fileDetails(item)} · {storage}<br />Added {new Date(item.createdAt).toLocaleString()}</p>
      {item.USERINFO && <p>Reviewed USERINFO · {item.USERINFO.map(f => f.field).join(', ')}. Only one shared resume can supply facts.</p>}
      {item.location && <p>Location: <bdi>{item.location}</bdi></p>}
      {text && <textarea className="w-full" rows={6} aria-label="Saved text" value={text} readOnly />}
      {item.hasText && <label className="flex items-center gap-2">
        <input type="checkbox" checked={item.share} onChange={(event) => {
          const share = event.currentTarget.checked;
          void run(() => setDocumentSharing(item.id, share), share ? 'Sharing enabled.' : 'Sharing disabled.');
        }} />
        {item.USERINFO ? 'Share resume summary and matching USERINFO fields with the chat provider' :
          'Share relevant text with the chat provider. Asking about your resume shares all of its text.'}
      </label>}
      <div className="flex flex-wrap gap-4 underline-offset-4">
        {item.hasText && <button className="underline" onClick={() => {
          if (text) setText('');
          else void run(async () => setText(await documentText(item.id)), '');
        }}>{text ? 'Hide text' : 'View saved text'}</button>}
        {(item.mode === 'copy' || item.linked) && <button className="underline"
          onClick={() => void run(async () => {
            const file = await getDocumentFile(item.id);
            download(file, file.name);
          }, 'Download requested.')}>
          Download
        </button>}
        {reference && <>
          <input hidden ref={input} type="file" accept={extensions} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void run(() => verifyReselection(item.id, file), 'File matches the saved reference.');
          }} />
          <button className="underline" onClick={() => input.current?.click()}>Reselect and verify</button>
        </>}
        <button className="underline" onClick={() => {
          if (window.confirm(`Delete “${item.name}” and its saved data from the library? The original file stays on disk.${item.share && item.USERINFO ? ' Other shared resumes will become private until you choose one again.' : ''}`)) {
            void run(() => deleteDocument(item.id), '');
          }
        }}>Delete</button>
      </div>
      {status && <p role="status">{status}</p>}
    </fieldset>
  </li>;
}

export function DocumentSettings() {
  const [items, setItems] = useState<DocumentInfo[]>([]);
  const [status, setStatus] = useState('Loading documents…');
  const request = useRef(0);
  const [usage, setUsage] = useState<Usage | null>();

  const refresh = useCallback(() => {
    const current = ++request.current;
    void getDocumentLibraryUsage().then(result => {
      if (current === request.current) setUsage(result);
    }).catch(() => {
      if (current === request.current) setUsage(null);
    });
    void listDocuments().then((records) => {
      if (current !== request.current) return;
      setItems(records);
      setStatus(records.length ? '' : 'No documents saved yet.');
    }).catch(() => {
      if (current === request.current) setStatus('Could not load documents. Reload settings to try again.');
    });
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      request.current++;
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);

  return <section className="space-y-3" aria-labelledby="document-heading">
    <h2 id="document-heading">Documents</h2>
    <p className="text-sm">Files stay local until you attach one to a site. Text sharing is off by default.</p>
    <Attachment items={items} />
    <DocumentImport refresh={refresh} />
    <DocumentRecovery hasDocuments={items.length > 0} refresh={refresh} usage={usage} />
    {status && <p role="status">{status}</p>}
    <ul>{items.map((item) => <DocumentRow key={item.id} item={item} refresh={refresh} />)}</ul>
  </section>;
}
