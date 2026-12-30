import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { getPageDetail } from '../../src/settings/preferences';
import type { PageDetail } from '../../src/agent/compact';
import { defaultShortcut, readShortcut, shortcutFrom, shortcutLabel, type Shortcut } from '../../src/settings/shortcut';

const details: Record<PageDetail, string> = {
  light: 'Light: fastest and cheapest, 40 controls',
  balanced: 'Balanced: 80 controls',
  full: 'Full: 160 controls and long text, slower',
};

function ShortcutField({ value, save }: { value: Shortcut; save: (shortcut: Shortcut) => void }) {
  const [recording, setRecording] = useState(false);
  const [hint, setHint] = useState('');

  useEffect(() => {
    if (!recording) return;
    let only: KeyboardEvent | undefined;
    const finish = (shortcut?: Shortcut) => {
      setRecording(false);
      if (shortcut) save(shortcut);
    };
    // A combination counts on key down. A lone modifier counts once it is released.
    const down = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') return finish();
      if (event.repeat) return;
      const next = shortcutFrom(event);
      if (!next) { only = undefined; return setHint('Add Ctrl, Alt or Meta, or use a function key.'); }
      if (next.hold) only = event;
      else finish(next);
    };
    const up = (event: KeyboardEvent) => {
      event.preventDefault();
      if (only?.code === event.code) finish(shortcutFrom(event));
    };
    const blur = () => setRecording(false);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', blur);
    };
  }, [recording]);

  return <div>
    <div className="setting">
      <span>Shortcut</span>
      <button type="button" className="key" aria-pressed={recording} onClick={() => { setHint(''); setRecording(!recording); }}>
        {recording ? 'Press keys…' : shortcutLabel(value)}</button>
    </div>
    <p role="status">{hint || (recording ? 'Press a combination, or tap one modifier to use it as a hold key. Esc cancels.' : 'Works on sites where OpenTabs has access. Applies to open tabs at once.')}</p>
    {!recording && JSON.stringify(value) !== JSON.stringify(defaultShortcut) &&
      <button type="button" className="text" onClick={() => save(defaultShortcut)}>Use {shortcutLabel(defaultShortcut).toLowerCase()} again</button>}
  </div>;
}

export function AssistantSettings() {
  const [shortcut, setShortcut] = useState(defaultShortcut);
  const [startWith, setStartWith] = useState('voice');
  const [detail, setDetail] = useState<PageDetail>('balanced');
  const [error, setError] = useState('');

  useEffect(() => {
    void browser.storage.local.get(['shortcut', 'startWith']).then(saved => {
      setShortcut(readShortcut(saved.shortcut));
      setStartWith(saved.startWith === 'chat' ? 'chat' : 'voice');
    });
    void getPageDetail().then(setDetail);
  }, []);

  function save(settings: Record<string, unknown>) {
    setError('');
    void browser.storage.local.set(settings).catch(() => setError('Could not save this setting. Try again.'));
  }

  return <section aria-labelledby="assistant-heading">
    <h2 id="assistant-heading">Assistant</h2>
    <ShortcutField value={shortcut} save={next => { setShortcut(next); save({ shortcut: next }); }} />
    <label className="setting"><span>Opens with</span>
      <select value={startWith} onChange={event => { setStartWith(event.target.value); save({ startWith: event.target.value }); }}>
        <option value="voice">Voice</option>
        <option value="chat">Chat</option>
      </select>
    </label>
    <label className="setting"><span>Page detail</span>
      <select value={detail} onChange={event => { setDetail(event.target.value as PageDetail); save({ pageDetail: event.target.value }); }}>
        {Object.entries(details).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    <p>How much of the page goes to the model at each step. It drops by itself when the model’s context runs low.</p>
    {error && <p role="alert">{error}</p>}
  </section>;
}
