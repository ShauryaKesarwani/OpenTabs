import { browser } from 'wxt/browser';
import { maxAudioBytes, maxMessageLength, maxSpeechAudioBytes, type AssistantReply, type AssistantRequest } from '../protocol/assistant';
import { getProviderSettings, providerPermission, publicProvider, speechProvider } from '../settings/provider';
import { providerFetch, readProviderBytes } from './openai-http';

export async function handleProviderRequest(request: AssistantRequest): Promise<AssistantReply> {
  const settings = await getProviderSettings();
  if (request.type === 'provider-info') return { provider: settings ? publicProvider(settings) : null };
  if (!settings) return { error: 'Configure your provider in OpenTabs Settings.' };

  const provider = request.type === 'chat' ? settings
    : speechProvider(settings, request.type === 'transcribe' ? 'stt' : 'tts');
  const { model } = provider;
  if (!model || request.baseUrl !== provider.baseUrl || request.model !== model) {
    return { error: 'Provider settings changed. Review the destination and try again.' };
  }

  if (!await browser.permissions.contains({ origins: [providerPermission(provider.baseUrl)] })) {
    return { error: 'Grant access to the provider by saving its URL in OpenTabs Settings.' };
  }

  const headers = new Headers();
  let body: BodyInit;
  let path: string;

  try {
    if (request.type === 'transcribe') {
      const bytes = Uint8Array.from(atob(request.audio), (character) => character.charCodeAt(0));
      if (bytes.length > maxAudioBytes) return { error: 'The recording is too large.' };
      const form = new FormData();
      form.set('file', new Blob([bytes], { type: request.mimeType }), `recording.${request.mimeType.split('/')[1]}`);
      form.set('model', model);
      body = form;
      path = 'audio/transcriptions';
    } else if (request.type === 'speech') {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify({ model, input: request.input, voice: 'alloy', response_format: 'mp3' });
      path = 'audio/speech';
    } else {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify({ model, messages: request.messages });
      path = 'chat/completions';
    }

    const response = await providerFetch(provider, path, { method: 'POST', headers, body });
    if (!response.ok) return { error: `The provider returned HTTP ${response.status}.` };

    if (request.type === 'speech') {
      const mimeType = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
      if (!mimeType || !['audio/mpeg', 'audio/mp3', 'application/octet-stream'].includes(mimeType)) {
        return { error: 'The provider did not return MP3 audio.' };
      }
      const bytes = await readProviderBytes(response, maxSpeechAudioBytes);
      if (!bytes.length) return { error: 'The provider returned empty audio.' };
      return { speechAudio: bytes.toBase64() };
    }

    const data = await response.json();
    const result: unknown = request.type === 'transcribe' ? data?.text : data?.choices?.[0]?.message?.content;
    if (typeof result !== 'string' || !result.trim()) return { error: 'The provider returned no text.' };
    return { text: result.trim().slice(0, maxMessageLength) };
  } catch {
    return { error: 'Could not complete the request. Check your endpoint, model and connection.' };
  }
}
