import { providerDefaults, type ProviderEndpoint } from '../../src/settings/provider';

// A known service has a fixed address, so only its key is asked for.
export function EndpointFields({ value, fixed, onChange }: {
  value: ProviderEndpoint;
  fixed?: boolean;
  onChange: (endpoint: ProviderEndpoint) => void;
}) {
  return <>
    {!fixed && <label className="grid gap-1">
      API base URL
      <input type="url" required value={value.baseUrl} maxLength={2048}
        autoComplete="off" spellCheck={false} placeholder={providerDefaults.baseUrl}
        onChange={(event) => onChange({ baseUrl: event.target.value, apiKey: '' })} />
    </label>}
    <label className="grid gap-1">
      API key
      <input type="password" value={value.apiKey} maxLength={4096}
        autoComplete="off" onChange={(event) => onChange({ baseUrl: value.baseUrl, apiKey: event.target.value })} />
    </label>
  </>;
}
