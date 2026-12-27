import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getAssistantVisibility, setAssistantVisibility } from '../../src/settings/assistant-visibility';
import { ProviderSettingsForm } from './ProviderSettingsForm';
import { MemorySettings } from './MemorySettings';
import { DocumentSettings } from './DocumentSettings';
import './style.css';

function Settings() {
  const [visible, setVisible] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('Loading settings…');

  useEffect(() => {
    void getAssistantVisibility().then((value) => {
      setVisible(value);
      setStatus('');
    }).catch(() => setStatus('Could not load settings. Reload this tab to try again.'));
  }, []);

  async function save(nextValue: boolean) {
    setSaving(true);
    setStatus('Saving…');
    try {
      await setAssistantVisibility(nextValue);
      setVisible(nextValue);
      setStatus('Saved. Refresh the test page to apply.');
    } catch {
      setStatus('Could not save the setting. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main>
      <h1>OpenTabs Settings</h1>
      <DocumentSettings />
      <label className="visibility-setting">
        <input type="checkbox" checked={visible === true} disabled={visible === null || saving}
          onChange={(event) => void save(event.currentTarget.checked)} />
        Show the floating character on the test page
      </label>
      <p role="status">{status}</p>
      <ProviderSettingsForm />
      <MemorySettings />
    </main>
  );
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('OpenTabs settings root is missing.');
}
createRoot(root).render(<Settings />);
