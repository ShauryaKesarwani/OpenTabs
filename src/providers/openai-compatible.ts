import { browser } from 'wxt/browser';
import { maxAudioBytes, maxMessageLength, maxSpeechAudioBytes, type AssistantReply, type AssistantRequest } from '../protocol/assistant';
import { getProviderSettings, providerPermission, publicProvider, speechProvider } from '../settings/provider';
import { providerFetch, readProviderBytes } from './openai-http';
import { google, groq, groqVoice } from './speech-presets';
import { googleSpeech } from './google-speech';

export async function handleProviderRequest(request: Exclude<AssistantRequest, { type: 'chat' }>): Promise<AssistantReply> {
  const settings = await getProviderSettings();
  if (request.type === 'provider-info') return { provider: settings ? publicProvider(settings) : null };
  if (!settings) return { error: 'Configure your provider in OpenTabs Settings.' };

  const provider = speechProvider(settings, request.type === 'transcribe' ? 'stt' : 'tts');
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
    if (provider.baseUrl === google) return await googleSpeech(request, provider.apiKey);
    const voice = provider.baseUrl === groq ? groqVoice(model) : undefined;
    if (request.type === 'transcribe') {
      const bytes = Uint8Array.from(atob(request.audio), (character) => character.charCodeAt(0));
      if (bytes.length > maxAudioBytes) return { error: 'The recording is too large.' };
      const form = new FormData();
      form.set('file', new Blob([bytes], { type: request.mimeType }), `recording.${request.mimeType.split('/')[1]}`);
      form.set('model', model);
      body = form;
      path = 'audio/transcriptions';
    } else {
      headers.set('Content-Type', 'application/json');
      if (voice && request.input.length > 200) return { error: 'Groq Orpheus supports up to 200 characters. Ask for a shorter reply.' };
      body = JSON.stringify({ model, input: request.input, voice: voice ?? 'alloy', response_format: voice ? 'wav' : 'mp3' });
      path = 'audio/speech';
    }

    const response = await providerFetch(provider, path, { method: 'POST', headers, body });
    if (!response.ok) return { error: `The provider returned HTTP ${response.status}.` };

    if (request.type === 'speech') {
      const mimeType = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
      if (!mimeType || !['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'application/octet-stream'].includes(mimeType)) {
        return { error: 'The provider did not return MP3 or WAV audio.' };
      }
      const bytes = await readProviderBytes(response, maxSpeechAudioBytes);
      if (!bytes.length) return { error: 'The provider returned empty audio.' };
      return { speechAudio: bytes.toBase64(), mimeType: mimeType.includes('wav') || voice ? 'audio/wav' : 'audio/mpeg' };
    }

    const data = await response.json();
    const result: unknown = data?.text;
    if (typeof result !== 'string' || !result.trim()) return { error: 'The provider returned no text.' };
    return { text: result.trim().slice(0, maxMessageLength) };
  } catch {
    return { error: 'Could not complete the request. Check your endpoint, model and connection.' };
  }
}
