import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { reminderSettings, type Reminder } from '../../src/settings/reminders';

export function Reminders() {
  const [timer, setTimer] = useState<Reminder>();
  const [suggest, setSuggest] = useState(false);
  const [label, setLabel] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [repeat, setRepeat] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const refresh = async () => {
      const settings = await browser.storage.local.get(['reminder', 'suggestUnfinished']);
      setTimer(reminderSettings.safeParse(settings.reminder).data);
      setSuggest(settings.suggestUnfinished === true);
    };
    void refresh();
    browser.storage.local.onChanged.addListener(refresh);
    return () => browser.storage.local.onChanged.removeListener(refresh);
  }, []);

  function update(settings: Record<string, unknown>) {
    setError('');
    void browser.storage.local.set(settings).catch(() => setError('Could not save reminder settings.'));
  }

  return <form className="mt-4 grid gap-2" onSubmit={event => {
    event.preventDefault();
    const timer = reminderSettings.safeParse({ label, minutes, repeat, due: Date.now() + minutes * 60000 });
    if (timer.success) update({ reminder: timer.data, reminderNotice: null });
    else setError('Enter a reminder and a whole number of minutes from 1 to 10,080.');
  }}>
    <h3>Background reminders</h3>
    <p>One local timer. A badge appears on the extension icon when due. Open the assistant to see the reminder.</p>
    {timer ? <>
      <p role="status">{timer.label} · {new Date(timer.due).toLocaleString()}{timer.repeat && ` · every ${timer.minutes} minutes`}</p>
      <button type="button" onClick={() => update({ reminder: null, reminderNotice: null })}>Cancel timer</button>
    </> : <>
      <label>Reminder<input value={label} maxLength={120} required onChange={e => setLabel(e.target.value)} /></label>
      <label>Minutes<input type="number" min={1} max={10080} required value={minutes || ''}
        onChange={e => setMinutes(Number(e.target.value))} /></label>
      <label><input type="checkbox" checked={repeat} onChange={e => setRepeat(e.target.checked)} /> Repeat</label>
      <button type="submit">Start timer</button>
    </>}
    <label><input type="checkbox" checked={suggest} onChange={e => update({ suggestUnfinished: e.target.checked })} />
      Suggest returning to unfinished chats after 15 minutes of inactivity</label>
    {error && <p role="alert">{error}</p>}
  </form>;
}
