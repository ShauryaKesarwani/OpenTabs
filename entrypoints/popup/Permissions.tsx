import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { getShortcutSite, toggleShortcut } from './shortcut-site';
import { canShareContext, requestContextPermission } from '../../src/settings/browser-context';

const tabsPermission = { permissions: ['tabs' as const] };

export function Permissions() {
  const [site, setSite] = useState<Awaited<ReturnType<typeof getShortcutSite>>>();
  const [tabs, setTabs] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    void canShareContext().then((allowed) => setNeedsConsent(!allowed));
    void getShortcutSite().then(setSite, () => setStatus('Could not check site access.'));
    void browser.permissions.contains(tabsPermission).then(setTabs, () => setStatus('Could not check tab access.'));
  }, []);

  async function toggleTabs() {
    const changed = tabs
      ? await browser.permissions.remove(tabsPermission)
      : await browser.permissions.request(tabsPermission);
    setTabs(await browser.permissions.contains(tabsPermission));
    return changed ? '' : 'Tab access was not changed.';
  }

  async function change(action: () => Promise<string>) {
    setBusy(true);
    setStatus('');
    try {
      setStatus(await action());
    } catch {
      setStatus('Could not change access. Check browser permissions.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Optional access">
      <p>Hold <strong>right Ctrl</strong> for 0.5 seconds to open the assistant.</p>
      {site === 'fixture' ? <p>Shortcut active on this fixture.</p> : site ? (
        <button disabled={busy} onClick={() => void change(async () => {
          const message = await toggleShortcut(site);
          setSite(await getShortcutSite());
          return message;
        })}>
          {site.enabled ? 'Disable' : 'Enable'} shortcut on {site.site}
        </button>
      ) : <p>Site shortcuts require a regular web page.</p>}
      <p>Browser tasks can include up to 10 recent loaded tab titles and sites. Search other tabs on demand.</p>
      {needsConsent && <button disabled={busy} onClick={() => void change(async () => {
        const allowed = await requestContextPermission();
        setNeedsConsent(!allowed);
        return allowed ? 'Browser context enabled for opted-in tasks.' : 'Access declined.';
      })}>Allow page and browsing data for browser tools</button>}
      <button disabled={busy || tabs === undefined} onClick={() => void change(toggleTabs)}>
        {tabs ? 'Revoke tab access' : 'Grant tab access'}
      </button>
      <p role="status">{status}</p>
    </section>
  );
}
