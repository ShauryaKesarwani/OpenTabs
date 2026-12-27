import { useState } from 'react';
import { browser } from 'wxt/browser';
import { listProviderModels, modelSupport, type Capability, type CatalogModel } from '../../src/providers/model-catalog';
import { normalizeBaseUrl, providerPermission, type ProviderEndpoint } from '../../src/settings/provider';

const buttonClass = 'rounded-md border border-slate-400 px-2 py-1 text-sm disabled:opacity-50';

const names = { imageInput: 'Vision', stt: 'STT', tts: 'TTS' };

function supportLabel(support: ReturnType<typeof modelSupport>) {
  return support ? support.supported ? 'Supported' : 'Not supported' : 'Unknown';
}

export function ProviderModelField({ endpoint, model, label, required, capability, onChange }: {
  endpoint: ProviderEndpoint;
  model: string;
  label: string;
  required?: boolean;
  capability: Capability;
  onChange: (value: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{
    endpoint: ProviderEndpoint; status: string; models?: CatalogModel[]; showPicker?: boolean;
  }>();
  const current = result?.endpoint.baseUrl === endpoint.baseUrl && result.endpoint.apiKey === endpoint.apiKey
    ? result : undefined;
  const selected = current?.models?.find(({ id }) => id === model.trim()) ?? { id: model.trim() };
  const support = modelSupport(endpoint.baseUrl, selected, capability);
  const name = names[capability];

  async function query(loadModels: boolean) {
    if (pending) return;
    setPending(true);
    setResult({ ...current, endpoint, status: loadModels ? 'Loading models…' : 'Checking connection…' });
    try {
      const baseUrl = normalizeBaseUrl(endpoint.baseUrl);
      if (!await browser.permissions.request({ origins: [providerPermission(baseUrl)] })) {
        setResult({ endpoint, status: 'Provider access was declined.' });
        return;
      }
      const reply = await listProviderModels({ baseUrl, apiKey: endpoint.apiKey.trim() });
      if ('error' in reply) {
        setResult({ endpoint, status: reply.error });
        return;
      }
      setResult({
        endpoint,
        status: loadModels
          ? reply.models.length ? `Found ${reply.models.length} model IDs.` : 'No model IDs were listed. Enter one manually.'
          : 'Connected: /models returned a model list. No inference was run.',
        models: reply.models,
        showPicker: loadModels || current?.showPicker,
      });
    } catch (error) {
      setResult({ endpoint, status: error instanceof Error && error.message.startsWith('Use an HTTPS')
        ? error.message : 'Could not check the provider. Verify the API base URL and browser permissions.' });
    } finally {
      setPending(false);
    }
  }

  return <div className="grid gap-2">
    <label className="grid gap-1">
      {label}
      <input type="text" value={model} required={required} maxLength={200} autoComplete="off" spellCheck={false}
        className="rounded-md border border-slate-400 bg-white px-2 py-1 text-slate-950"
        onChange={(event) => onChange(event.target.value)} />
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={buttonClass} disabled={pending} onClick={() => void query(true)}>Load models</button>
      <button type="button" className={buttonClass} disabled={pending} onClick={() => void query(false)}>Check connection</button>
    </div>
    {current?.showPicker && !!current.models?.length && <label className="grid gap-1">
      Choose a discovered model
      <select value={current.models.some(({ id }) => id === model) ? model : ''} onChange={(event) => onChange(event.target.value)}
        className="rounded-md border border-slate-400 bg-white px-2 py-1 text-slate-950">
        <option value="" disabled>Select a model ID</option>
        {current.models.map((item) => <option key={item.id} value={item.id}>
          {item.id} · {name}: {supportLabel(modelSupport(endpoint.baseUrl, item, capability))}
        </option>)}
      </select>
    </label>}
    {model.trim() && <p aria-live="polite" className="text-sm">
      <strong>{capability === 'imageInput' ? 'Vision (image input)' : name}: </strong>
      {supportLabel(support)} · {support?.source ?? (current?.models
        ? 'No conclusive provider metadata.' : 'Load models to check provider metadata.')}
    </p>}
    <p role="status" className="text-sm">{current?.status}</p>
  </div>;
}
