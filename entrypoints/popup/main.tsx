import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { isBackgroundCheckReply, type BackgroundCheckRequest } from '../../src/protocol/background-check';
import './style.css';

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
      <h1>OpenTabs</h1>
      <button type="button" onClick={checkBackground} disabled={status === 'checking'}>
        Check background
      </button>
      <p role="status">{statusText[status]}</p>
    </main>
  );
}

createRoot(root).render(<Popup />);
