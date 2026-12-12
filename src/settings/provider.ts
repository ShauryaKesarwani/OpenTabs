import { browser } from 'wxt/browser';

export type ProviderSettings = {
  baseUrl: string;
  apiKey: string;
  model: string;
  transcriptionModel: string;
};

export type PublicProvider = Omit<ProviderSettings, 'apiKey'>;

const key = 'openAiCompatibleProvider';
export const providerDefaults: ProviderSettings = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  transcriptionModel: '',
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

export async function getProviderSettings(): Promise<ProviderSettings | null> {
  const stored: unknown = (await browser.storage.local.get(key))[key];
  if (!stored || typeof stored !== 'object') return null;
  const values = { ...providerDefaults, ...stored };
  if (typeof values.baseUrl !== 'string' || typeof values.apiKey !== 'string' ||
      typeof values.model !== 'string' || !values.model.trim() ||
      typeof values.transcriptionModel !== 'string') return null;
  try {
    return { ...values, baseUrl: normalizeBaseUrl(values.baseUrl) };
  } catch {
    return null;
  }
}

export async function saveProviderSettings(settings: ProviderSettings) {
  await browser.storage.local.set({ [key]: settings });
}

export function publicProvider({ baseUrl, model, transcriptionModel }: ProviderSettings): PublicProvider {
  return { baseUrl, model, transcriptionModel };
}
