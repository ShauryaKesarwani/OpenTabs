import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { listMemories, memoryLimit, updateMemory, type Memory } from '../../src/memory';

function MemoryRow({ record, refresh }: { record: Memory; refresh: () => Promise<Memory[]> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shared = record.scope === 'chat';

  async function save(edit: { text: string; share: boolean } | null) {
    setBusy(true);
    try {
      await updateMemory(record, edit);
      await refresh();
    } catch {
      setError('Could not apply this change. Reload settings and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="border-t border-slate-300 py-3">
      <fieldset disabled={busy} className="grid gap-2">
        <legend className="mb-1 text-sm">
          {record.source === 'learned' ? `Learned preference · ${record.evidenceCount} of 4 turns` : 'Saved from chat'} · {new Date(record.createdAt).toLocaleString()}
          {record.revision > 1 && ` · Updated ${new Date(record.updatedAt).toLocaleString()}`}
        </legend>
        {draft === null ? <>
          <p className="whitespace-pre-wrap wrap-anywhere">{record.text}</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={shared}
              onChange={(event) => void save({ text: record.text, share: event.currentTarget.checked })} />
            Share with the chat provider when relevant
          </label>
          <div className="flex gap-4 text-sm underline-offset-4">
            <button className="underline" onClick={() => setDraft(record.text)}>Edit</button>
            <button className="underline" onClick={() => {
              if (window.confirm('Permanently delete this memory?')) void save(null);
            }}>Delete</button>
          </div>
        </> : <>
          <textarea className="rounded-md border p-2" aria-label="Memory text" value={draft}
            maxLength={memoryLimit} onChange={(event) => setDraft(event.currentTarget.value)} />
          {shared && <p className="text-sm">Editing turns off sharing until you enable it again.</p>}
          <div className="flex gap-4 text-sm">
            <button className="underline disabled:opacity-50" disabled={!draft.trim()}
              onClick={() => void save({ text: draft, share: false })}>Save changes</button>
            <button className="underline" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </>}
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </li>
  );
}

export function MemorySettings() {
  const [learning, setLearning] = useState<boolean>();
  const [records, setRecords] = useState<Memory[]>([]);
  const [status, setStatus] = useState('Loading memories…');

  async function refresh() {
    const items = await listMemories();
    setRecords(items);
    setStatus(items.length ? '' : 'No memories saved yet.');
    return items;
  }

  useEffect(() => {
    void browser.storage.local.get('learningEpoch').then(data => setLearning(!!data.learningEpoch));
    const load = () => void refresh().catch(() => setStatus('Could not load memories. Reload settings.'));
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);

  async function download() {
    try {
      const data = JSON.stringify(await refresh(), null, 2);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      link.download = 'opentabs-memories.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setStatus('Could not export memories. Try again.');
    }
  }

  return (
    <section className="mt-6 space-y-3 border-t border-slate-300 pt-4" aria-labelledby="memory-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="memory-heading" className="text-xl font-semibold">Memories</h2>
        {records.length > 0 && <button className="text-sm underline" onClick={() => void download()}>
          Export all as JSON
        </button>}
      </div>
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={!!learning} disabled={learning === undefined}
          onChange={event => {
            const enabled = event.currentTarget.checked;
            void browser.storage.local.set({ learningEpoch: enabled ? crypto.randomUUID() : null })
              .then(() => setLearning(enabled), () => setStatus('Could not change learning settings.'));
          }} /> Learn preferences from chat
      </label>
      <p className="text-sm">Every four turns, look locally for explicit preferences or repeated choices about reply style, units, travel and themes. Private chats are excluded. Review learned notes here before sharing.</p>
      <p className="text-sm">Use /remember for other facts. Sharing is off by default for each memory.</p>
      {status && <p role="status">{status}</p>}
      <ul>{records.map((record) => <MemoryRow key={`${record.id}:${record.revision}`} record={record}
        refresh={refresh} />)}</ul>
    </section>
  );
}
