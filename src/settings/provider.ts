import { browser } from 'wxt/browser';
import { browserVoice } from '../providers/speech-presets';
import { validWindow, type CatalogModel } from '../providers/model-catalog';

export type ProviderEndpoint = {
  baseUrl: string;
  apiKey: string;
};

export type SpeechSettings = {
  model: string;
  // Read aloud only.
  voice?: string;
  speed?: number;
  separateEndpoint: ProviderEndpoint | null;
};

export type ProviderSettings = ProviderEndpoint & {
  chatMetadata?: CatalogModel;
  model: string;
  stt: SpeechSettings;
  tts: SpeechSettings;
};

type PublicModel = { baseUrl: string; model: string };
export type PublicProvider = PublicModel & { chatMetadata?: CatalogModel; stt: PublicModel; tts: PublicModel & { voice?: string; speed?: number } };

const key = 'openAiCompatibleProvider';
export const providerDefaults: ProviderSettings = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  stt: { model: '', separateEndpoint: null },
  tts: { model: browserVoice, separateEndpoint: null },
};

export function normalizeBaseUrl(value: string): string {
  const url = new URL(value.trim());
  const loopback = ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('Use an HTTPS API base URL, or HTTP on localhost, without credentials, a query or fragment.');
  }
  return url.href.replace(/\/+$/, '');
}

export function providerPermission(baseUrl: string): string {
  const { protocol, hostname } = new URL(baseUrl);
  return `${protocol}//${hostname}/*`;
}

export function speechProvider(settings: ProviderSettings, kind: 'stt' | 'tts'): ProviderEndpoint & { model: string; voice?: string; speed?: number } {
  const { model, separateEndpoint, voice, speed } = settings[kind];
  const { baseUrl, apiKey } = separateEndpoint ?? settings;
  return { baseUrl, apiKey, model, ...(voice && { voice }), ...(speed && { speed }) };
}

// Without a speech model, replies are read by the device itself.
function readVoice(value: unknown): SpeechSettings {
  const { voice, speed } = (value ?? {}) as { voice?: unknown; speed?: unknown };
  const { model, separateEndpoint } = readSpeechSettings(value);
  return { model: model || browserVoice, separateEndpoint, ...(typeof voice === 'string' && voice && { voice: voice.slice(0, 200) }),
    ...(typeof speed === 'number' && speed >= .5 && speed <= 2 && { speed }) };
}

function readSpeechSettings(value: unknown, fallbackModel = ''): SpeechSettings {
  if (!value || typeof value !== 'object' || !('model' in value) || typeof value.model !== 'string') {
    return { model: fallbackModel, separateEndpoint: null };
  }
  const endpoint = 'separateEndpoint' in value ? value.separateEndpoint : null;
  if (endpoint === null) return { model: value.model, separateEndpoint: null };
  if (!endpoint || typeof endpoint !== 'object' || !('baseUrl' in endpoint) ||
      typeof endpoint.baseUrl !== 'string' || !('apiKey' in endpoint) || typeof endpoint.apiKey !== 'string') {
    return { model: '', separateEndpoint: null };
  }
  try {
    return { model: value.model, separateEndpoint: { baseUrl: normalizeBaseUrl(endpoint.baseUrl), apiKey: endpoint.apiKey } };
  } catch {
    return { model: '', separateEndpoint: null };
  }
}

export async function getProviderSettings(): Promise<ProviderSettings | null> {
  const stored: unknown = (await browser.storage.local.get(key))[key];
  if (!stored || typeof stored !== 'object') return null;
  const values = { ...providerDefaults, ...stored };
  if (typeof values.baseUrl !== 'string' || typeof values.apiKey !== 'string' ||
      typeof values.model !== 'string' || !values.model.trim()) return null;
  try {
    const legacyModel = 'transcriptionModel' in stored && typeof stored.transcriptionModel === 'string'
      ? stored.transcriptionModel : '';
    const metadata = values.chatMetadata;
    const chatMetadata: CatalogModel = { id: values.model };
    if (metadata?.id === values.model) {
      if (validWindow(metadata.contextLength)) chatMetadata.contextLength = metadata.contextLength;
      for (const key of ['imageInput', 'stt', 'tts'] as const) {
        const flag = metadata[key];
        if (typeof flag === 'boolean' || flag === null) chatMetadata[key] = flag;
      }
    }
    return {
      chatMetadata,
      baseUrl: normalizeBaseUrl(values.baseUrl), apiKey: values.apiKey, model: values.model,
      stt: readSpeechSettings('stt' in stored ? stored.stt : undefined, legacyModel),
      tts: readVoice('tts' in stored ? stored.tts : undefined),
    };
  } catch {
    return null;
  }
}

export async function saveProviderSettings(settings: ProviderSettings) {
  await browser.storage.local.set({ [key]: settings });
}

export function publicProvider(settings: ProviderSettings): PublicProvider {
  function publicModel({ baseUrl, model }: PublicModel): PublicModel {
    return { baseUrl, model };
  }
  return {
    ...publicModel(settings),
    chatMetadata: settings.chatMetadata,
    stt: publicModel(speechProvider(settings, 'stt')),
    tts: (({ apiKey, ...voice }) => voice)(speechProvider(settings, 'tts')),
  };
}
