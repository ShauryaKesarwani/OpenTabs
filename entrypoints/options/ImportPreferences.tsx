import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { importPreferences } from '../../src/memory';
import { importReview } from '../../src/memory/import';
import { importPrompt, importSources, parsePreferences, type ImportSource } from '../../src/memory/import-prompt';

export function ImportPreferences({ onSaved }: { onSaved: () => void }) {
  const [items, setItems] = useState<{ text: string; keep: boolean }[]>();
  const [source, setSource] = useState<ImportSource>();
  const [share, setShare] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [manual, setManual] = useState(false);
  const [pasted, setPasted] = useState('');
  const [status, setStatus] = useState('');

  function review(list: string[], source?: ImportSource) {
    setSource(source);
    setWaiting(false);
    setItems(list.map(text => ({ text, keep: true })));
    setStatus(list.length ? '' : 'That answer had no preferences to import.');
  }

  useEffect(() => {
    async function load(showReview: boolean) {
      const saved = await browser.storage.session.get(['importReview', 'importJob']);
      const job = saved.importJob as { until: number } | null | undefined;
      setWaiting(!!job && job.until > Date.now());
      const found = importReview.safeParse(saved.importReview).data;
      if (!found) return;
      review(found.items, found.source);
      if (showReview) document.getElementById('import-preferences')?.scrollIntoView();
    }
    const changed = (changes: Record<string, unknown>) => {
      if (changes.importReview || changes.importJob) void load(!!changes.importReview);
    };
    void load(!location.hash);
    browser.storage.session.onChanged.addListener(changed);
    return () => browser.storage.session.onChanged.removeListener(changed);
  }, []);

  async function start(source: ImportSource) {
    setStatus('');
    try {
      // First await in the click, so Firefox still accepts it as a user action.
      if (!await browser.permissions.request({ origins: [...importSources[source].origins] })) {
        return setStatus(`OpenTabs needs access to ${importSources[source].name} to read its answer. You can paste it below instead.`);
      }
      const reply = await browser.runtime.sendMessage({ type: 'import-start', source });
      if (!reply?.started) setStatus(reply?.error ?? 'Could not start the import. Try again.');
    } catch { setStatus('Could not start the import. Paste the answer below instead.'); }
  }

  async function copy() {
    setManual(true);
    try {
      await navigator.clipboard.writeText(importPrompt());
      setStatus('Prompt copied. Send it to any assistant, then paste its answer here.');
    } catch { setStatus('Could not copy. Select the prompt below instead.'); }
  }

  async function finish(save: boolean) {
    try {
      const chosen = parsePreferences((items ?? []).filter(item => item.keep).map(item => item.text).join('\n'));
      const added = save ? await importPreferences(chosen, share, source) : 0;
      await browser.storage.session.set({ importReview: null });
      setItems(undefined);
      setPasted('');
      setStatus(save ? added ? `Saved ${added} preference${added === 1 ? '' : 's'}.` : 'You already had all of these.' : '');
      if (added) onSaved();
    } catch { setStatus('Could not save. Check learning and site settings.'); }
  }

  return <div id="import-preferences" className="import">
    <h3>Bring your preferences</h3>
    {items?.length ? <>
      <p>Keep what is right. You can edit any line.</p>
      <ul className="review">{items.map((item, index) => <li key={index}>
        <input type="checkbox" aria-label={`Keep: ${item.text}`} checked={item.keep}
          onChange={event => setItems(items.map((other, i) => i === index ? { ...other, keep: event.target.checked } : other))} />
        <input aria-label="Preference" value={item.text} maxLength={200}
          onChange={event => setItems(items.map((other, i) => i === index ? { ...other, text: event.target.value } : other))} />
      </li>)}</ul>
      <label className="check"><input type="checkbox" checked={share} onChange={event => setShare(event.target.checked)} />
        Use these in every chat. They are sent to your chat provider.</label>
      <div className="row">
        <button type="button" className="primary" disabled={!items.some(item => item.keep)} onClick={() => void finish(true)}>Save preferences</button>
        <button type="button" onClick={() => void finish(false)}>Discard</button>
      </div>
    </> : waiting ? <>
      <p role="status">Waiting for the answer in the other tab. It comes back here for review.</p>
      <div className="row"><button type="button" onClick={() => {
        setWaiting(false);
        void browser.runtime.sendMessage({ type: 'import-cancel' });
      }}>Cancel import</button></div>
    </> : <>
      <p>The browser asks for access to the selected assistant’s site. OpenTabs opens a chat there, sends one prompt, and brings its answer here for review.</p>
      <div className="row">
        {(Object.keys(importSources) as ImportSource[]).map(source => <button type="button" className="primary" key={source}
          onClick={() => void start(source)}>Import from {importSources[source].name}</button>)}
        <button type="button" onClick={() => void copy()}>Copy prompt</button>
      </div>
      <p>Using Gemini, Copilot, Grok or another assistant? Copy the prompt, send it there and paste the answer back.</p>
      <details open={manual} onToggle={event => setManual(event.currentTarget.open)}>
        <summary>See the prompt or paste an answer</summary>
        <p className="prompt">{importPrompt()}</p>
        <textarea rows={4} aria-label="Pasted answer" placeholder="Paste the list here" maxLength={8000} value={pasted}
          onChange={event => setPasted(event.target.value)} />
        <div className="row"><button type="button" disabled={!pasted.trim()} onClick={() => review(parsePreferences(pasted))}>Review pasted list</button></div>
      </details>
    </>}
    {status && <p role="status">{status}</p>}
  </div>;
}
