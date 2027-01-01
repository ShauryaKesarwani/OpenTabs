import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { getShortcutSite, toggleShortcut } from './shortcut-site';
import { canShareContext, everywhere as allSites, requestContextPermission } from '../../src/settings/browser-context';
import { defaultShortcut, readShortcut, shortcutHint } from '../../src/settings/shortcut';
import { webAccess } from '../../src/settings/site-access';

const tabsPermission = { permissions: ['tabs' as const] };

export function Permissions({ openAfterGrant = true }: { openAfterGrant?: boolean }) {
  const [site, setSite] = useState<Awaited<ReturnType<typeof getShortcutSite>>>();
  const [tabs, setTabs] = useState<boolean>();
  const [everywhere, setEverywhere] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);
  const [status, setStatus] = useState('');
  const [shortcut, setShortcut] = useState(shortcutHint(defaultShortcut));

  useEffect(() => {
    void browser.storage.local.get('shortcut').then(saved => setShortcut(shortcutHint(readShortcut(saved.shortcut))));
    void canShareContext().then((allowed) => setNeedsConsent(!allowed));
    void browser.permissions.contains(webAccess).then(setEverywhere);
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
      <p>{everywhere ? `${shortcut} OpenTabs on any regular website.`
        : 'The browser asks for access to regular websites and open tab titles. This enables the shortcut across sites, lets tasks follow links and tabs, and lets OpenTabs find tabs by title.'}</p>
      <button className={everywhere ? '' : 'primary'} disabled={busy || everywhere === undefined} onClick={() => void change(async () => {
        const changed = everywhere ? await browser.permissions.remove({ origins: [...webAccess.origins, ...allSites.origins] })
          : await browser.permissions.request({ ...allSites, ...tabsPermission });
        setEverywhere(await browser.permissions.contains(webAccess));
        setTabs(await browser.permissions.contains(tabsPermission));
        if (!changed) return 'Access unchanged.';
        if (everywhere) return 'All-site access removed. Reload open pages to apply.';
        if (openAfterGrant) {
          const launched = await browser.runtime.sendMessage({ type: 'launch-assistant' });
          if (launched?.opened) window.close();
        }
        return 'Ready on regular websites.';
      })}>{everywhere ? 'Remove all-site access' : openAfterGrant ? 'Enable across sites & open' : 'Allow access across sites'}</button>
      <details><summary>Individual permissions</summary>
      {everywhere ? null : site === 'fixture' ? <p>Shortcut active on this fixture.</p> : site ? (
        <><p>Site access lets the OpenTabs shortcut run on {site.site}.</p><button disabled={busy} onClick={() => void change(async () => {
          const message = await toggleShortcut(site);
          setSite(await getShortcutSite());
          return message;
        })}>
          {site.enabled ? 'Disable' : 'Enable'} shortcut on {site.site}
        </button></>
      ) : <p>To allow the shortcut for one site, open the toolbar popup while you’re on that site.</p>}
      {needsConsent && <><p>Firefox asks to let the selected provider receive page content and browsing activity when you opt in to browser tools for a chat.</p>
        <button disabled={busy} onClick={() => void change(async () => {
        const allowed = await requestContextPermission();
        setNeedsConsent(!allowed);
        return allowed ? 'Browser context enabled for opted-in tasks.' : 'Access declined.';
      })}>Allow page and browsing data for browser tools</button></>}
      <p>Tab access lets OpenTabs search your open tabs and include titles and sites of up to nine other recently used, loaded tabs in browser tasks.</p>
      <button disabled={busy || tabs === undefined} onClick={() => void change(toggleTabs)}>
        {tabs ? 'Revoke tab access' : 'Grant tab access'}
      </button>
      </details>
      <p role="status">{status}</p>
    </section>
  );
}
