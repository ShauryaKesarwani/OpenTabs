import { useState } from 'react';
import { browser } from 'wxt/browser';
import { requestContextPermission } from '../../src/settings/browser-context';

export function Grant({ tabs }: { tabs: boolean }) {
  const [error, setError] = useState('');
  async function grant() {
    try {
      const ok = await (tabs ? browser.permissions.request({ permissions: ['tabs'] }) : requestContextPermission());
      if (ok) window.close();
      else setError('Access declined. Close this tab to return.');
    } catch { setError('Could not request access. Check browser extension permissions.'); }
  }
  return <main>
    <h1>{tabs ? 'Allow tab lookup?' : 'Allow browser tools?'}</h1>
    <p>{tabs ? 'OpenTabs needs tab access to find matching titles and sites in this window.'
      : 'Firefox requires permission to share page content and browsing activity with your selected provider.'}</p>
    <p>Return within one minute to continue your request.</p>
    <div className="mt-4 flex gap-3">
      <button className="rounded bg-blue-700 px-3 py-2 text-white" onClick={() => void grant()}>Allow and return</button>
      <button onClick={() => window.close()}>Cancel</button>
    </div>
    <p role="alert">{error}</p>
  </main>;
}
