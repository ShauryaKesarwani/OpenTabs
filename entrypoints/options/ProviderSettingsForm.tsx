import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import {
  getProviderSettings, normalizeBaseUrl, providerDefaults, providerPermission,
  saveProviderSettings, type ProviderSettings,
} from '../../src/settings/provider';

const fields: { key: keyof ProviderSettings; label: string; placeholder?: string }[] = [
  { key: 'baseUrl', label: 'API base URL', placeholder: 'https://api.openai.com/v1' },
  { key: 'apiKey', label: 'API key' },
  { key: 'model', label: 'Chat model', placeholder: 'gpt-4o-mini' },
  { key: 'transcriptionModel', label: 'Transcription model (optional)', placeholder: 'whisper-1' },
];

export function ProviderSettingsForm() {
  const [values, setValues] = useState(providerDefaults);
  const [disabled, setDisabled] = useState(true);
  const [status, setStatus] = useState('');

  useEffect(() => {
    void getProviderSettings().then((saved) => {
      if (saved) setValues(saved);
      setDisabled(false);
    }).catch(() => setStatus('Could not load provider settings. Reload and try again.'));
  }, []);

  async function save() {
    setDisabled(true);
    setStatus('');
    try {
      const baseUrl = normalizeBaseUrl(values.baseUrl);
      const model = values.model.trim();
      if (!model) throw new Error('Enter a chat model.');
      const settings = { baseUrl, model, apiKey: values.apiKey.trim(), transcriptionModel: values.transcriptionModel.trim() };
      if (!await browser.permissions.request({ origins: [providerPermission(baseUrl)] })) {
        setStatus('Provider access was declined.');
        return;
      }
      await saveProviderSettings(settings);
      setValues(settings);
      setStatus('Saved. Close and reopen the chat to refresh its provider settings.');
    } catch (error: unknown) {
      setStatus(error instanceof Error && error.message.startsWith('Use an HTTPS')
        ? error.message : 'Could not save. Check the API URL and chat model.');
    } finally {
      setDisabled(false);
    }
  }

  return (
    <section className="space-y-3 border-t border-slate-300 pt-4" aria-labelledby="provider-heading">
      <h2 id="provider-heading" className="text-xl font-semibold">OpenAI-compatible provider</h2>
      <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {fields.map(({ key, label, placeholder }) => <label key={key} className="grid gap-1">
          {label}
          <input type={key === 'apiKey' ? 'password' : key === 'baseUrl' ? 'url' : 'text'}
            value={values[key]} required={key === 'baseUrl' || key === 'model'} disabled={disabled}
            autoComplete="off" spellCheck={false} placeholder={placeholder}
            maxLength={key === 'baseUrl' ? 2048 : key === 'apiKey' ? 4096 : 200}
            className="rounded-md border border-slate-400 bg-white px-2 py-1 text-slate-950"
            onChange={(event) => setValues({ ...values, [key]: event.target.value })} />
        </label>)}
        <p className="text-sm">The API key is stored locally in this browser profile without extra encryption. Chat messages and confirmed recordings go to the endpoint above.</p>
        <button type="submit" disabled={disabled} className="justify-self-start rounded-md bg-slate-900 px-3 py-2 text-white disabled:opacity-50">Save provider</button>
        <p role="status">{status}</p>
      </form>
    </section>
  );
}
