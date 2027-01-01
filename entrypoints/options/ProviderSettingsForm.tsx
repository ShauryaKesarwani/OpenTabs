import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { ProviderModelField } from './ProviderModelField';
import { ChatPresets } from './ChatPresets';
import { contextWindow } from '../../src/providers/model-catalog';
import type { CatalogModel } from '../../src/providers/model-catalog';
import { EndpointFields } from './EndpointFields';
import { ReadAloudFields } from './ReadAloudFields';
import { google, sttPresets } from '../../src/providers/speech-presets';
import {
  getProviderSettings, normalizeBaseUrl, providerDefaults, providerPermission,
  saveProviderSettings, speechProvider, type ProviderEndpoint, type SpeechSettings,
} from '../../src/settings/provider';

function cleanEndpoint(endpoint: ProviderEndpoint): ProviderEndpoint {
  return { baseUrl: normalizeBaseUrl(endpoint.baseUrl), apiKey: endpoint.apiKey.trim() };
}

function cleanSpeech({ model, separateEndpoint, ...voice }: SpeechSettings): SpeechSettings {
  return { ...voice, model: model.trim(), separateEndpoint: separateEndpoint ? cleanEndpoint(separateEndpoint) : null };
}

export function ProviderSettingsForm() {
  const [values, setValues] = useState(providerDefaults);
  const [catalog, setCatalog] = useState<{ endpoint: ProviderEndpoint; models: CatalogModel[] }>();
  const [limit, setLimit] = useState('');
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

  const updateInput = (stt: SpeechSettings) => setValues(previous => ({ ...previous, stt }));

  async function save() {
    setDisabled(true);
    setStatus('');
    try {
      const settings = {
        ...cleanEndpoint(values), model: values.model.trim(),
        chatMetadata: { ...chatMetadata, id: values.model.trim(), ...(limit && { contextLength: Number(limit) }) },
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
    <section className="space-y-3" aria-labelledby="provider-heading">
      <h2 id="provider-heading">Providers</h2>
      <p>Choose a service for chat, then set up voice if you need it.</p>
      <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <fieldset disabled={disabled} className="grid gap-4">
          <fieldset className="grid gap-2">
            <legend className="px-1 font-semibold">Chat provider</legend>
            <ChatPresets url={values.baseUrl} choose={preset => {
              setLimit('');
              setCatalog(undefined);
              setStatus('');
              setValues({ ...values, ...preset });
            }} />
            <EndpointFields value={values} onChange={(endpoint) => {
              if (endpoint.baseUrl !== values.baseUrl) setLimit('');
              setValues({ ...values, ...endpoint });
            }} />
            <ProviderModelField endpoint={values} model={values.model} label="Chat model ID" required
              metadata={chatMetadata} onCatalog={setCatalog}
              onChange={(model) => { setLimit(''); setValues((previous) => ({ ...previous, model })); }} />
            <details><summary>Advanced</summary>
            <label className="grid gap-1">Context window (tokens)
              <input type="number" min={1} max={100000000} value={limit}
                placeholder={String(contextWindow(values.baseUrl, chatMetadata ?? { id: values.model }) ?? 'Auto · enter a limit if unknown')}
                onChange={event => setLimit(event.target.value)} />
            </label>
            </details>
          </fieldset>
          <fieldset id="stt" className="grid gap-2">
            <legend className="px-1 font-semibold">Voice input</legend>
            <div className="flex flex-wrap gap-2">
              {sttPresets.map(preset => <button key={preset.name} type="button"
                aria-pressed={speechProvider(values, 'stt').baseUrl.replace(/\/+$/, '') === preset.baseUrl && !!values.stt.model}
                onClick={() => updateInput({ model: preset.model,
                  separateEndpoint: values.baseUrl.replace(/\/+$/, '') === preset.baseUrl ? null
                    : values.stt.separateEndpoint?.baseUrl === preset.baseUrl ? values.stt.separateEndpoint
                    : { baseUrl: preset.baseUrl, apiKey: '' } })}>{preset.name}</button>)}
            </div>
            {values.stt.separateEndpoint?.baseUrl === google && <p className="text-sm">Gemini uses the Interactions API. Enter your Google AI key below.</p>}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!values.stt.separateEndpoint}
                onChange={(event) => updateInput({ ...values.stt, separateEndpoint: event.target.checked ? null : { baseUrl: '', apiKey: '' } })} />
              Use the chat provider’s URL and API key
            </label>
            {values.stt.separateEndpoint && <EndpointFields value={values.stt.separateEndpoint}
              onChange={(separateEndpoint) => updateInput({ ...values.stt, separateEndpoint })} />}
            <ProviderModelField endpoint={speechProvider(values, 'stt')} model={values.stt.model} label="Transcription model ID (optional)"
              onChange={(model) => updateInput({ ...values.stt, model })} />
          </fieldset>
          <ReadAloudFields values={values} onChange={tts => setValues(previous => ({ ...previous, tts }))} />
          <p className="text-sm">Model lists are supplied by the endpoint and may include models for other capabilities. You can type any model ID. API keys are stored in this browser profile without extra encryption.</p>
          <div className="save-row">
            <button type="submit" className="primary">Save providers</button>
            <div>
              <p>Saving may ask for browser access to the configured endpoints for chat and speech requests.</p>
              <p role="status">{status}</p>
            </div>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
