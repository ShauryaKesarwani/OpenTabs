import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { isBackgroundCheckReply, type BackgroundCheckRequest } from '../../src/protocol/background-check';
import { themePage } from '../../src/settings/theme';
import './style.css';
import { Permissions } from './Permissions';
import { webAccess } from '../../src/settings/site-access';
import { onboardingCursorKey } from '../../src/settings/onboarding';

themePage();
const root = document.getElementById('root');

if (!root) {
  throw new Error('OpenTabs popup root is missing.');
}

const statusText = {
  idle: '',
  checking: 'Checking…',
  ready: 'The background is running.',
  error: 'Could not reach the background. Try again.',
};

function Popup() {
  const [status, setStatus] = useState<keyof typeof statusText>('idle');

  const [launchStatus, setLaunchStatus] = useState('');

  useEffect(() => {
    // Keep the setup menu for first use and restricted pages.
    void Promise.all([browser.permissions.contains(webAccess), browser.storage.local.get(onboardingCursorKey)])
      .then(([allowed, saved]) => {
        const step = saved[onboardingCursorKey];
        if (allowed && (step === undefined || step === 'summary')) void launchAssistant();
      }).catch(() => {});
  }, []);

  async function launchAssistant(view?: 'new' | 'history') {
    setLaunchStatus('Opening…');
    try {
      const result = await browser.runtime.sendMessage({ type: 'launch-assistant', view });
      if (result?.opened === true) {
        window.close();
        return;
      }
    } catch {
      // Show the same fallback if the active tab could not be reached.
    }
    setLaunchStatus('Open a regular web page and try again.');
  }

  async function checkBackground() {
    setStatus('checking');
    try {
      const request: BackgroundCheckRequest = { type: 'background-check' };
      const reply: unknown = await browser.runtime.sendMessage(request);
      setStatus(isBackgroundCheckReply(reply) ? 'ready' : 'error');
    } catch {
      setStatus('error');
    }
  }

  return (
    <main>
      <h1><img src="/icons/blob-48.png" width="24" height="24" alt="" />OpenTabs</h1>
      <button id="launch" className="primary" type="button" onClick={() => void launchAssistant()}>Open assistant</button>
      <div className="row">
        <button type="button" onClick={() => void launchAssistant('new')}>New chat</button>
        <button type="button" onClick={() => void launchAssistant('history')}>History</button>
        <button type="button" onClick={() => void browser.runtime.openOptionsPage()}>Settings</button>
      </div>
      <button type="button" onClick={() => {
        void browser.tabs.create({ url: `${browser.runtime.getURL('/options.html')}#onboarding` })
          .catch(() => setLaunchStatus('Could not open the setup guide. Try again.'));
      }}>Setup guide</button>
      {launchStatus && <p role="status">{launchStatus}</p>}
      <Permissions />
      <button type="button" className="text" onClick={checkBackground} disabled={status === 'checking'}>Check background</button>
      <p role="status">{statusText[status]}</p>
    </main>
  );
}

createRoot(root).render(<Popup />);
