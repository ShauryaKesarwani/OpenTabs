import { useEffect, useRef, useState } from 'react';
import { Attachment } from './Attachment';
import {
  deleteDocument, documentText, getDocumentFile, listDocuments, setDocumentSharing, verifyReselection,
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
      <button className="rounded-md border px-3 py-2 font-medium disabled:opacity-50"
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

async function download(id: string) {
  const file = await getDocumentFile(id);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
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

  return <li className="border-t border-slate-300 py-3">
    <fieldset disabled={busy} className="min-w-0 space-y-2 wrap-anywhere text-sm">
      <legend className="text-base font-medium"><bdi>{item.name}</bdi></legend>
      <p>{fileDetails(item)} · {storage}<br />Added {new Date(item.createdAt).toLocaleString()}</p>
      {item.location && <p>Location: <bdi>{item.location}</bdi></p>}
      {text && <textarea className="w-full rounded border p-2" rows={6} aria-label="Saved text" value={text} readOnly />}
      {item.hasText && <label className="flex items-center gap-2">
        <input type="checkbox" checked={item.share} onChange={(event) => {
          const share = event.currentTarget.checked;
          void run(() => setDocumentSharing(item.id, share), share ? 'Sharing enabled.' : 'Sharing disabled.');
        }} />
        Share relevant text with the chat provider
      </label>}
      <div className="flex flex-wrap gap-4 underline-offset-4">
        {item.hasText && <button className="underline" onClick={() => {
          if (text) setText('');
          else void run(async () => setText(await documentText(item.id)), '');
        }}>{text ? 'Hide text' : 'View saved text'}</button>}
        {(item.mode === 'copy' || item.linked) && <button className="underline"
          onClick={() => void run(() => download(item.id), 'Download requested.')}>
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
          if (window.confirm(`Delete “${item.name}” and its saved data from the library? The original file stays on disk.`)) {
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

  function refresh() {
    const current = ++request.current;
    void listDocuments().then((records) => {
      if (current !== request.current) return;
      setItems(records);
      setStatus(records.length ? '' : 'No documents saved yet.');
    }).catch(() => {
      if (current === request.current) setStatus('Could not load documents. Reload settings to try again.');
    });
  }

  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  return <section className="mt-6 space-y-3 border-t border-slate-300 pt-4" aria-labelledby="document-heading">
    <h2 id="document-heading" className="text-xl font-semibold">Document library</h2>
    <p className="text-sm">Files stay local until you attach one to a site. Text sharing is off by default.</p>
    <Attachment items={items} />
    <DocumentImport refresh={refresh} />
    {status && <p role="status">{status}</p>}
    <ul>{items.map((item) => <DocumentRow key={item.id} item={item} refresh={refresh} />)}</ul>
  </section>;
}
