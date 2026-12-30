import { useState } from 'react';
import { browser } from 'wxt/browser';
import { beginDemo, endDemo } from '../browser/demo-form';
import { startDemoForm, stopDemoForm } from '../protocol/demo-form';

export function DemoFormControl() {
  const [pending, setPending] = useState<string>();
  const [status, setStatus] = useState({ text: '', tone: 'text-(--quiet)' });

  async function fill() {
    const taskId = beginDemo();
    setPending(taskId);
    setStatus({ text: 'Inspecting and filling the demo fields…', tone: 'text-(--accent)' });
    try {
      const result = await browser.runtime.sendMessage({ ...startDemoForm, taskId });
      endDemo(taskId, result?.verified === true);
      setStatus(result?.verified === true
        ? { text: 'Both demo fields filled and verified.', tone: 'text-(--good)' }
        : { text: typeof result?.error === 'string' ? result.error : 'No response. Refresh the fixture and reopen OpenTabs.', tone: 'text-(--bad)' });
    } catch {
      setStatus({ text: 'OpenTabs disconnected. Check the fields, then refresh the fixture.', tone: 'text-(--bad)' });
    } finally {
      endDemo(taskId);
      setPending(undefined);
    }
  }

  return <div className="space-y-2">
    <button className="chat-button" type="button" onClick={(event) => {
      if (!event.nativeEvent.isTrusted) return;
      if (!pending) return void fill();
      void browser.runtime.sendMessage({ ...stopDemoForm, taskId: pending }).catch(() => {});
      endDemo(pending);
      setStatus({ text: 'Stopping…', tone: 'text-(--accent)' });
    }}>{pending ? 'Stop' : 'Fill demo form'}</button>
    <p role="status" className={status.tone}>{status.text}</p>
  </div>;
}
