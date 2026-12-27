import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { ProviderModelField } from './ProviderModelField';
import type { CatalogModel } from '../../src/providers/model-catalog';
import {
  getProviderSettings, normalizeBaseUrl, providerDefaults, providerPermission,
  saveProviderSettings, speechProvider, type ProviderEndpoint, type SpeechSettings,
} from '../../src/settings/provider';

const inputClass = 'rounded-md border border-slate-400 bg-white px-2 py-1 text-slate-950';

function EndpointFields({ value, onChange }: {
  value: ProviderEndpoint;
  onChange: (endpoint: ProviderEndpoint) => void;
}) {
  return <>
    <label className="grid gap-1">
      API base URL
      <input className={inputClass} type="url" required value={value.baseUrl} maxLength={2048}
        autoComplete="off" spellCheck={false} placeholder={providerDefaults.baseUrl}
        onChange={(event) => onChange({ baseUrl: event.target.value, apiKey: value.apiKey })} />
    </label>
    <label className="grid gap-1">
      API key
      <input className={inputClass} type="password" value={value.apiKey} maxLength={4096}
        autoComplete="off" onChange={(event) => onChange({ baseUrl: value.baseUrl, apiKey: event.target.value })} />
    </label>
  </>;
}

function cleanEndpoint(endpoint: ProviderEndpoint): ProviderEndpoint {
  return { baseUrl: normalizeBaseUrl(endpoint.baseUrl), apiKey: endpoint.apiKey.trim() };
}

function cleanSpeech({ model, separateEndpoint }: SpeechSettings): SpeechSettings {
  return { model: model.trim(), separateEndpoint: separateEndpoint ? cleanEndpoint(separateEndpoint) : null };
}

export function ProviderSettingsForm() {
  const [values, setValues] = useState(providerDefaults);
  const [catalog, setCatalog] = useState<{ endpoint: ProviderEndpoint; models: CatalogModel[] }>();
  const chatMetadata = catalog?.endpoint.baseUrl === values.baseUrl && catalog.endpoint.apiKey === values.apiKey
    ? catalog.models.find(item => item.id === values.model.trim()) : undefined;
  const [disabled, setDisabled] = useState(true);
  const [status, setStatus] = useState('');

  useEffect(() => {
    void getProviderSettings().then((saved) => {
      if (saved) {
        setValues(saved);
        if (saved.chatMetadata) setCatalog({ endpoint: saved, models: [saved.chatMetadata] });
      }
      setDisabled(false);
    }).catch(() => setStatus('Could not load provider settings. Reload and try again.'));
  }, []);

  async function save() {
    setDisabled(true);
    setStatus('');
    try {
      const settings = {
        ...cleanEndpoint(values), model: values.model.trim(),
        ...(chatMetadata && { chatMetadata }),
        stt: cleanSpeech(values.stt), tts: cleanSpeech(values.tts),
      };
      if (!settings.model) {
        setStatus('Enter a chat model ID.');
        return;
      }
      const origins = new Set([providerPermission(settings.baseUrl)]);
      for (const kind of ['stt', 'tts'] as const) {
        const endpoint = settings[kind].separateEndpoint;
        if (endpoint && settings[kind].model) origins.add(providerPermission(endpoint.baseUrl));
      }
      if (!await browser.permissions.request({ origins: [...origins] })) {
        setStatus('Provider access was declined.');
        return;
      }
      await saveProviderSettings(settings);
      setValues(settings);
      setStatus('Saved. Close and reopen the assistant to refresh its provider settings.');
    } catch (error: unknown) {
      setStatus(error instanceof Error && error.message.startsWith('Use an HTTPS')
        ? error.message : 'Could not save the provider settings.');
    } finally {
      setDisabled(false);
    }
  }

  return (
    <section className="space-y-3 border-t border-slate-300 pt-4" aria-labelledby="provider-heading">
      <h2 id="provider-heading" className="text-xl font-semibold">OpenAI-compatible providers</h2>
      <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <fieldset disabled={disabled} className="grid gap-4">
          <fieldset className="grid gap-2 rounded-md border border-slate-300 p-3">
            <legend className="px-1 font-semibold">Chat provider</legend>
            <EndpointFields value={values} onChange={(endpoint) => setValues({ ...values, ...endpoint })} />
            <ProviderModelField endpoint={values} model={values.model} label="Chat model ID" required
              metadata={chatMetadata} onCatalog={setCatalog}
              onChange={(model) => setValues((previous) => ({ ...previous, model }))} />
          </fieldset>
          {(['stt', 'tts'] as const).map((kind) => {
            const speech = values[kind];
            function update(next: SpeechSettings) {
              setValues((previous) => ({ ...previous, [kind]: next }));
            }
            return <fieldset key={kind} className="grid gap-2 rounded-md border border-slate-300 p-3">
              <legend className="px-1 font-semibold">{kind === 'stt' ? 'Speech to text (STT)' : 'Text to speech (TTS)'}</legend>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!speech.separateEndpoint}
                  onChange={(event) => update({
                    ...speech, separateEndpoint: event.target.checked ? null : { baseUrl: '', apiKey: '' },
                  })} />
                Use the chat provider’s URL and API key
              </label>
              {speech.separateEndpoint && <EndpointFields value={speech.separateEndpoint}
                onChange={(separateEndpoint) => update({ ...speech, separateEndpoint })} />}
              <ProviderModelField endpoint={speechProvider(values, kind)} model={speech.model}
                label={kind === 'stt' ? 'Transcription model ID (optional)' : 'Speech model ID (optional)'}
                onChange={(model) => update({ ...speech, model })} />
            </fieldset>;
          })}
          <p className="text-sm">Model lists are supplied by the endpoint and may include models for other capabilities. You can type any model ID. API keys are stored in this browser profile without extra encryption.</p>
          <button type="submit" className="justify-self-start rounded-md bg-slate-900 px-3 py-2 text-white disabled:opacity-50">Save providers</button>
        </fieldset>
        <p role="status">{status}</p>
      </form>
    </section>
  );
}
