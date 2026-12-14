import { useState } from 'react';
import { browser } from 'wxt/browser';
import { startDemoForm } from '../protocol/demo-form';

export function DemoFormControl() {
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState({ text: '', tone: 'text-slate-300' });

  async function fill() {
    setPending(true);
    setStatus({ text: 'Inspecting and filling the demo fields…', tone: 'text-sky-300' });
    try {
      const result = await browser.runtime.sendMessage(startDemoForm);
      setStatus(result?.verified === true
        ? { text: 'Both demo fields filled and verified.', tone: 'text-emerald-300' }
        : { text: typeof result?.error === 'string' ? result.error : 'The demo did not return a result.', tone: 'text-rose-300' });
    } catch {
      setStatus({ text: 'Lost contact with OpenTabs. Check the fields before trying again.', tone: 'text-rose-300' });
    } finally {
      setPending(false);
    }
  }

  return <div className="space-y-2">
    <button className="chat-button" type="button" disabled={pending}
      onClick={(event) => { if (event.nativeEvent.isTrusted) void fill(); }}>Fill demo form</button>
    <p role="status" className={status.tone}>{status.text}</p>
  </div>;
}
