import { useState } from 'react';
import { browser } from 'wxt/browser';
import { everywhere, requestContextPermission, sitePattern, type Access } from '../../src/settings/browser-context';

const tabs = { permissions: ['tabs' as const] };
const copy: Record<Access, [title: string, reason: string, button: string]> = {
  page: ['Allow browser tools?', 'Firefox requires permission to share page content and browsing activity with your selected provider.', 'Allow and return'],
  tabs: ['Allow tab lookup?', 'OpenTabs needs this to find open tabs by title and site.', 'Allow and return'],
  sites: ['Let OpenTabs continue there?', 'Your request leads to a site OpenTabs cannot open yet.', 'Allow on every site'],
  screen: ['Let OpenTabs see the page?', 'Games, maps and pictures can only be seen, not read. The browser allows pictures of a page only with access to all sites. You still review the first picture.', 'Allow on every site'],
};

// Opened by a running task. It closes itself, and the task goes on.
export function Grant({ kind, site }: { kind: Access; site?: string }) {
  const [error, setError] = useState('');
  const [title, reason, button] = copy[kind];
  async function grant(request: () => Promise<boolean>) {
    try {
      if (await request()) window.close();
      else setError('Nothing was changed. Try again, or press Not now.');
    } catch { setError('Could not request access. Check the browser’s extension permissions.'); }
  }
  return <main className="grant">
    <img src="/icons/blob-48.png" width="48" height="48" alt="" />
    <h1>{title}</h1>
    {site && <p><strong>{new URL(site).host}</strong></p>}
    <p>{reason}</p>
    <div className="choices">
      <button className="primary" onClick={() => void grant(() => kind === 'page' ? requestContextPermission()
        : browser.permissions.request(kind === 'tabs' ? tabs : { ...everywhere, ...tabs }))}>{button}</button>
      {kind === 'sites' && site && <button onClick={() => void grant(() => browser.permissions.request({ origins: [sitePattern(site)] }))}>Only this site</button>}
      <button onClick={() => window.close()}>Not now</button>
    </div>
    <p className="quiet">Your request continues once this window closes. You can remove access in Settings → General.</p>
    <p role="alert">{error}</p>
  </main>;
}
