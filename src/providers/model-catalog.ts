import type { ProviderEndpoint } from '../settings/provider';
import { providerFetch, readProviderBytes } from './openai-http';

export type CatalogModel = { id: string; imageInput?: boolean };

function readImageInput(model: object): boolean | undefined {
  // OpenRouter exposes the input list under architecture; some compatible APIs return it directly.
  const architecture = 'architecture' in model ? model.architecture : undefined;
  const modalities = 'input_modalities' in model ? model.input_modalities
    : architecture && typeof architecture === 'object' && 'input_modalities' in architecture
      ? architecture.input_modalities : undefined;
  if (!Array.isArray(modalities) || !modalities.length ||
      !modalities.every((entry: unknown) => typeof entry === 'string' && entry.trim())) return;
  return modalities.some((entry: string) => entry.trim().toLowerCase() === 'image');
}

function readModels(payload: unknown): CatalogModel[] | null {
  if (!payload || typeof payload !== 'object' || !('data' in payload) || !Array.isArray(payload.data)) return null;
  const models = new Map<string, Set<boolean>>();
  for (const item of payload.data as unknown[]) {
    if (!item || typeof item !== 'object' || !('id' in item) ||
        typeof item.id !== 'string' || !item.id.trim() || item.id.length > 200) continue;
    const capabilities = models.get(item.id) ?? new Set<boolean>();
    const imageInput = readImageInput(item);
    if (imageInput !== undefined) capabilities.add(imageInput);
    models.set(item.id, capabilities);
  }
  return [...models.keys()].sort().map((id) => {
    const capabilities = models.get(id);
    return { id, imageInput: capabilities?.size === 1 ? capabilities.values().next().value : undefined };
  });
}

// OpenAI's /models does not expose modalities. These exact IDs come from its model documentation.
const openAiImageInputs = new Map([
  ['gpt-4o-mini', true], ['gpt-4o-mini-2024-07-18', true],
  ['gpt-4.1', true], ['gpt-4.1-mini', true], ['gpt-5.4', true],
  ['gpt-3.5-turbo', false],
]);

export function selectedModelVision(baseUrl: string, model: string, models?: CatalogModel[]) {
  const reported = models?.find(({ id }) => id === model)?.imageInput;
  if (reported !== undefined) return { supported: reported, source: 'provider model list' };
  if (baseUrl.trim().replace(/\/+$/, '') !== 'https://api.openai.com/v1') return;
  const documented = openAiImageInputs.get(model);
  if (documented !== undefined) return { supported: documented, source: 'OpenAI model docs' };
}

export async function listProviderModels(endpoint: ProviderEndpoint): Promise<{ models: CatalogModel[] } | { error: string }> {
  try {
    const response = await providerFetch(endpoint, 'models', { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return { error: `Connection check failed: /models returned HTTP ${response.status}.` };
    const bytes = await readProviderBytes(response, 2_000_000);
    const models = readModels(JSON.parse(new TextDecoder().decode(bytes)));
    return models ? { models } : { error: 'The endpoint did not return an OpenAI-compatible model list.' };
  } catch {
    return { error: 'Could not read /models. Check the base URL, API key and provider compatibility.' };
  }
}
