import type { ProviderEndpoint } from '../settings/provider';
import { providerFetch, readProviderBytes } from './openai-http.ts';
import { google, groq, groqVoice } from './speech-presets.ts';

export type Capability = 'imageInput' | 'stt' | 'tts';
// null records conflicting claims, so a fallback cannot silently override them.
export type CatalogModel = { id: string; contextLength?: number } & Partial<Record<Capability, boolean | null>>;

export function validWindow(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 100_000_000;
}

export function contextWindow(baseUrl: string, model: CatalogModel) {
  if (validWindow(model.contextLength)) return model.contextLength;
  if (baseUrl === 'https://api.openai.com/v1' && model.id === 'gpt-4o-mini') return 128_000;
}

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

function record(model: CatalogModel, key: Capability, value: unknown) {
  if (typeof value !== 'boolean') return;
  model[key] = model[key] === undefined || model[key] === value ? value : null;
}

// Audio modalities alone don't imply support for the dedicated speech endpoints.
function readSpeech(model: CatalogModel, item: object) {
  const flags = 'capabilities' in item ? item.capabilities : undefined;
  for (const source of [item, flags]) {
    if (!source || typeof source !== 'object') continue;
    if ('stt' in source) record(model, 'stt', source.stt);
    if ('tts' in source) record(model, 'tts', source.tts);
    if ('speech_to_text' in source) record(model, 'stt', source.speech_to_text);
    if ('text_to_speech' in source) record(model, 'tts', source.text_to_speech);
  }
  for (const endpoints of ['supported_endpoints' in item && item.supported_endpoints,
    'endpoints' in item && item.endpoints]) {
    if (!Array.isArray(endpoints)) continue;
    for (const path of endpoints as unknown[]) {
      if (typeof path !== 'string') continue;
      if (/^\/?(?:(?:api\/)?v1\/)?audio\/transcriptions$/.test(path)) record(model, 'stt', true);
      if (/^\/?(?:(?:api\/)?v1\/)?audio\/speech$/.test(path)) record(model, 'tts', true);
    }
  }
}

function readModels(payload: unknown): CatalogModel[] | null {
  if (!payload || typeof payload !== 'object' || !('data' in payload) || !Array.isArray(payload.data)) return null;
  const models = new Map<string, CatalogModel>();
  for (const item of payload.data as unknown[]) {
    if (!item || typeof item !== 'object' || !('id' in item) ||
        typeof item.id !== 'string' || !item.id.trim() || item.id.length > 200) continue;
    const model = models.get(item.id) ?? { id: item.id };
    const limit = 'context_length' in item ? item.context_length :
      'context_window' in item ? item.context_window : 'max_model_len' in item ? item.max_model_len : undefined;
    if (validWindow(limit)) model.contextLength = Math.min(limit, model.contextLength ?? limit);
    record(model, 'imageInput', readImageInput(item));
    readSpeech(model, item);
    models.set(item.id, model);
  }
  return [...models.values()].sort((a, b) => a.id.localeCompare(b.id));
}

// OpenAI's /models does not expose modalities. These exact IDs come from its model documentation.
// https://developers.openai.com/api/docs/guides/speech-to-text/
// https://developers.openai.com/api/docs/guides/text-to-speech/
const vision = { imageInput: true, stt: false, tts: false };
const transcription = { stt: true, tts: false };
const synthesis = { stt: false, tts: true };
const openAiModels = new Map<string, Partial<Record<Capability, boolean>>>([
  ['gpt-4o-mini', vision], ['gpt-4o-mini-2024-07-18', vision],
  ['gpt-4.1', vision], ['gpt-4.1-mini', vision], ['gpt-5.4', vision],
  ['gpt-3.5-turbo', { imageInput: false, stt: false, tts: false }],
  ['whisper-1', transcription], ['gpt-transcribe', transcription],
  ['gpt-4o-transcribe', transcription], ['gpt-4o-transcribe-diarize', transcription],
  ['gpt-4o-mini-transcribe', transcription], ['gpt-4o-mini-transcribe-2025-12-15', transcription],
  ['tts-1', synthesis], ['tts-1-hd', synthesis], ['gpt-4o-mini-tts', synthesis],
  ['gpt-4o-mini-tts-2025-03-20', synthesis], ['gpt-4o-mini-tts-2025-12-15', synthesis],
]);

export function modelSupport(baseUrl: string, model: CatalogModel, capability: Capability) {
  const reported = model[capability];
  if (reported === null) return;
  if (reported !== undefined) return { supported: reported, source: 'provider model list' };
  const url = baseUrl.trim().replace(/\/+$/, '');
  if (url === groq) {
    const stt = ['whisper-large-v3', 'whisper-large-v3-turbo'].includes(model.id);
    if (stt || groqVoice(model.id)) return { supported: capability === (stt ? 'stt' : 'tts'), source: 'Groq speech docs' };
  }
  if (url === google && ['gemini-helium', 'gemini-3.8-flash-tts'].includes(model.id) && capability !== 'imageInput') {
    return { supported: capability === (model.id === 'gemini-helium' ? 'stt' : 'tts'), source: 'Google Gemini speech adapter' };
  }
  if (url !== 'https://api.openai.com/v1') return;
  const documented = openAiModels.get(model.id)?.[capability];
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
