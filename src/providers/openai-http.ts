import type { ProviderEndpoint } from '../settings/provider';

export async function providerFetch(endpoint: ProviderEndpoint, path: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  if (endpoint.apiKey) headers.set('Authorization', `Bearer ${endpoint.apiKey}`);
  return fetch(`${endpoint.baseUrl}/${path}`, {
    ...init, headers, credentials: 'omit', redirect: 'error', cache: 'no-store',
    signal: init?.signal ?? AbortSignal.timeout(45_000),
  });
}

export async function readProviderBytes(response: Response, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.body) throw new Error('The provider returned an empty response.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new Error('The provider response was too large.');
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}
