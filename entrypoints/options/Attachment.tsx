import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { destinations } from '../../src/protocol/attachment';
import { getDocumentFile, verifyReselection, type DocumentInfo } from '../../src/documents';

const [, tab, ticket, documentId] = location.hash.split('/');
const target = { frameId: 0, ...(documentId ? { documentId } : {}) };
const button = 'rounded-md border px-3 py-1.5 disabled:opacity-50';

export function Attachment({ items }: { items: DocumentInfo[] }) {
  const [destination, setDestination] = useState<{ origin: string; labels: string[] }>();
  const files = items.filter((file) => file.mode !== 'text');
  const [chosen, setChosen] = useState('');
  const [field, setField] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [done, setDone] = useState(false);
  const [reselected, setReselected] = useState<File>();
  const selected = files.find((file) => file.id === chosen);

  useEffect(() => {
    if (!ticket || !tab) return;
    void browser.tabs.sendMessage(Number(tab), { type: 'attachment-targets', ticket }, target)
      .then((reply) => {
        const data = destinations.parse(reply);
        if (!data.labels.length) return;
        setDestination(data);
      }).catch(() => setStatus('File request expired. Reopen Documents from the destination tab.'));
  }, []);

  async function attach() {
    if (!selected || busy || done || !destination) return;
    setBusy(true);
    setStatus('');
    try {
      if (reselected) await verifyReselection(selected.id, reselected);
      const file = reselected ?? await getDocumentFile(selected.id);
      const bytes = new Uint8Array(await file.arrayBuffer()).toBase64();
      // Consume the UI approval before sending: a disappearing tab may have accepted the file.
      setDone(true);
      const result = await browser.tabs.sendMessage(Number(tab), {
        type: 'attach-once', ticket, index: field, name: file.name, mime: file.type, bytes,
      }, target).catch(() => undefined);
      setStatus(result?.attached === true ? `Attached ${file.name}. Check the destination before submitting.`
        : 'Could not verify attachment. Check the page before trying again.');
    } catch {
      setStatus('File unavailable or changed. Reselect the original or import a new copy.');
    } finally {
      setBusy(false);
    }
  }

  if (!destination || done) return status ? <p role="status">{status}</p> : null;
  return <fieldset disabled={busy} className="grid gap-2 rounded-lg border p-3 text-sm">
    <legend className="px-1 font-semibold">Attach to {destination.origin}</legend>
    <p>This site can read or upload the file immediately. Choose the exact file and destination field.</p>
    <label>Field
      <select className="block w-full border p-1" value={field} onChange={(event) => setField(Number(event.target.value))}>
        {destination.labels.map((label, index) => <option key={index} value={index}>{index + 1}. {label}</option>)}
      </select>
    </label>
    <label>Saved file
      <select className="block w-full border p-1" value={chosen} onChange={(event) => {
        setChosen(event.target.value);
        setReselected(undefined);
      }}>
        <option value="">Choose a saved file</option>
        {files.map((file) => <option key={file.id} value={file.id}>
          {file.name} · {file.size} bytes · {new Date(file.createdAt).toLocaleString()}
        </option>)}
      </select>
    </label>
    {selected?.mode === 'reference' && <label>Reselect original {selected.linked ? 'if access expired' : ''} {selected.location}
      <input key={chosen} type="file" onChange={(event) => setReselected(event.target.files?.[0])} />
    </label>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={!selected || (selected.mode === 'reference' && !selected.linked && !reselected)}
        onClick={(event) => { if (event.nativeEvent.isTrusted) void attach(); }}>Attach once</button>
    </div>
    <p role="status">{status}</p>
  </fieldset>;
}
