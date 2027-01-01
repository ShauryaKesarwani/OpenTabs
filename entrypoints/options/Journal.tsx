import { useEffect, useState } from 'react';
import { addJournalNote, deleteJournalNote, searchJournal } from '../../src/memory';
import { journalLimit, journalPage, localDate, type JournalEntry } from '../../src/memory/journal';

export function Journal() {
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState<{ count: number; entries: JournalEntry[] }>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    const load = () => void searchJournal(query, offset).then(data => {
      if (current) setResult(data);
    }, () => { if (current) setStatus('Cannot read local journal.'); });
    load();
    window.addEventListener('focus', load);
    return () => { current = false; window.removeEventListener('focus', load); };
  }, [query, offset, revision]);

  async function change(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
      setStatus('Journal updated.');
      refresh(n => n + 1);
      setOffset(0);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not change journal.'); }
    finally { setBusy(false); }
  }

  return <fieldset disabled={busy} className="grid gap-2">
    <legend className="font-semibold">Local journal</legend>
    <p>Keep up to {journalLimit} notes about past work. At capacity, recording stops until you delete a note.
      Search stays here. Journal text never becomes instructions, memories or provider context.</p>
    <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      void change(async () => {
        await addJournalNote(String(data.get('date')), String(data.get('note')));
        form.reset();
        setQuery('');
      });
    }}>
      <label className="stack">Journal date<input required name="date" type="date" defaultValue={localDate()} max={localDate()} /></label>
      <label className="stack">Work note<textarea required name="note" maxLength={500} rows={2} /></label>
      <button>Add journal note</button>
    </form>
    {status && <p role="status">{status}</p>}
    <label className="stack">Search journal by text or date
      <input type="search" maxLength={100} value={query} onChange={event => { setQuery(event.currentTarget.value); setOffset(0); }} />
    </label>
    {result && <>
      <p>{result.count} matching notes</p>
      <ol>{result.entries.map(note => <li className="memory" key={note.id}>
        <time>{note.date}</time> · {note.source === 'user' ? 'Your note' : 'Activity'}
        <p className="wrap-anywhere whitespace-pre-wrap">{note.text}</p>
        <button className="text" onClick={() => {
          if (confirm('Delete this journal note permanently?')) void change(() => deleteJournalNote(note));
        }}>Delete note</button>
      </li>)}</ol>
      <div className="row">
        {offset > 0 && <button onClick={() => setOffset(offset - journalPage)}>Previous notes</button>}
        {offset + journalPage < result.count && <button onClick={() => setOffset(offset + journalPage)}>More notes</button>}
      </div>
    </>}
  </fieldset>;
}
