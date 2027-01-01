import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { commandChange, defaultPersonality, hostname, personalityLimit, reviewIntervals, webHost,
  type Policy, type LearningSettings as Settings } from '../../src/memory/policy';
import { getPolicy, savePolicy } from '../../src/settings/learning';

const list = (value: string) => value.split(/[\s,]+/).filter(Boolean);

export function LearningSettings({ commands = false }: { commands?: boolean }) {
  const [policy, setPolicy] = useState<Policy>();
  const [site, setSite] = useState('');
  const [command, setCommand] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const load = () => void getPolicy().then(setPolicy, () => setStatus('Could not read learning settings.'));
    load();
    const changed = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && changes.learningRevision) load();
    };
    browser.storage.onChanged.addListener(changed);
    const id = commands && /^#tab=(\d+)$/.exec(location.hash)?.[1];
    if (id) void browser.tabs.get(Number(id)).then(tab => {
      if (!tab.incognito && tab.url) setSite(webHost(tab.url));
    }).catch(() => {});
    return () => browser.storage.onChanged.removeListener(changed);
  }, [commands]);

  async function save(change: Partial<Settings>) {
    if (!policy) return;
    setBusy(true);
    try {
      setPolicy(await savePolicy(policy, change));
      setStatus('Learning settings saved.');
      setCommand('');
    } catch {
      setStatus('Could not save. Reload if settings changed. Use up to 100 hostnames per list.');
    } finally { setBusy(false); }
  }

  if (!policy) return <p role="status">{status || 'Loading learning settings…'}</p>;
  return <fieldset className="grid gap-3" disabled={busy}>
    <legend className="mb-2 font-semibold">Personality and learning</legend>
    {commands && <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      try { void save(commandChange(command, policy, site)); }
      catch (error) { setStatus((error as Error).message); }
    }}>
      <label className="stack">Learning command
        <input maxLength={270} autoComplete="off" value={command} onChange={event => setCommand(event.currentTarget.value)} placeholder="block example.org" />
      </label>
      <p>Use <code>block</code> {site ? <>for <bdi>{site}</bdi></> : 'when a site is available'}, <code>block example.org</code>,
        {' '}<code>pause</code>, <code>resume</code> or <code>cadence 4</code>.</p>
      <button className="primary" disabled={!command.trim()}>Run command</button>
    </form>}
    {status && <p role="status">{status}</p>}
    <form className="space-y-2" key={policy.personality} onSubmit={event => {
      event.preventDefault();
      void save({ personality: String(new FormData(event.currentTarget).get('style')) });
    }}>
      <label className="stack">Reply personality
        <textarea name="style" rows={3} defaultValue={policy.personality} maxLength={personalityLimit} />
      </label>
      <p>Sent with agent requests as style guidance. Keep private details out. Task instructions live in Skills.</p>
      <div className="row"><button>Save personality</button>
        <button type="button" onClick={() => void save({ personality: defaultPersonality })}>Restore default</button>
      </div>
    </form>
    <label className="check font-semibold"><input type="checkbox" checked={policy.paused}
      onChange={event => void save({ paused: event.currentTarget.checked })} /> Pause all learning</label>
    <p>Pausing stops suggestions, /remember and new journal notes. History, saved notes and existing sharing stay separate.</p>
    <fieldset className="grid gap-2" disabled={policy.paused}>
      <label className="check"><input type="checkbox" checked={policy.preferences}
        onChange={event => void save({ preferences: event.currentTarget.checked })} /> Learn preferences from chat</label>
      <label className="setting">Review preferences every
        <select value={policy.interval} onChange={event => void save({ interval: Number(event.currentTarget.value) as Policy['interval'] })}>
          {reviewIntervals.map(n => <option key={n} value={n}>{n} completed turns</option>)}
        </select>
      </label>
      <p>Looks for reply style, units and travel choices locally within one chat. Changing these settings starts a fresh review.</p>
      <label className="check"><input type="checkbox" checked={policy.facts}
        onChange={event => void save({ facts: event.currentTarget.checked })} /> Learn profile facts from my chat messages</label>
      <p>Suggest university, major, employer, industry or job title after a statement like “My major is Biology”.</p>
      <label className="check"><input type="checkbox" checked={policy.navigation}
        onChange={event => void save({ navigation: event.currentTarget.checked })} /> Suggest a preference when OpenTabs opens a new tab at my request</label>
      <label className="check"><input type="checkbox" checked={policy.journal}
        onChange={event => void save({ journal: event.currentTarget.checked })} /> Journal completed activity locally</label>
      <p>Saves a date and broad activity such as form work. No pages, addresses, field values or chat text.</p>
    </fieldset>
    <form key={JSON.stringify([policy.allow, policy.block])} className="space-y-2" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const allow = list(String(data.get('allow')));
      const block = list(String(data.get('block')));
      if ([...allow, ...block].some(site => !hostname(site))) return setStatus('Enter hostnames without URLs or wildcards.');
      void save({ allow, block });
    }}>
      <h3>Where learning works</h3>
      <p>Use hostnames such as example.org, one per line. Includes subdomains. A block always wins. Private tabs are excluded.</p>
      <label className="stack">Allow only (empty allows all eligible sites)
        <textarea name="allow" rows={2} defaultValue={policy.allow.join('\n')} />
      </label>
      <label className="stack">Block learning on
        <textarea name="block" rows={2} defaultValue={policy.block.join('\n')} />
      </label>
      <button>Save site lists</button>
      <p>These lists grant no browser permissions. They control new learning and /remember, leaving chat and sharing unchanged.</p>
    </form>
  </fieldset>;
}
