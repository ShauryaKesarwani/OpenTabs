import { browser } from 'wxt/browser';
import { maxAudioBytes, maxMessageLength, type AssistantReply, type AssistantRequest } from '../protocol/assistant';
import { getProviderSettings, providerPermission, publicProvider, speechProvider } from '../settings/provider';
import { providerFetch } from './openai-http';
import { google } from './speech-presets';
import { synthesize } from './speech';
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

  try {
    if (request.type === 'speech') return await synthesize(provider, request.input);
    if (provider.baseUrl === google) return await googleSpeech(request, provider.apiKey);
    const bytes = Uint8Array.from(atob(request.audio), (character) => character.charCodeAt(0));
    if (bytes.length > maxAudioBytes) return { error: 'The recording is too large.' };
    const form = new FormData();
    form.set('file', new Blob([bytes], { type: request.mimeType }), `recording.${request.mimeType.split('/')[1]}`);
    form.set('model', model);
    const response = await providerFetch(provider, 'audio/transcriptions', { method: 'POST', body: form });
    if (!response.ok) return { error: `The provider returned HTTP ${response.status}.` };
    const data = await response.json();
    const result: unknown = data?.text;
    if (typeof result !== 'string' || !result.trim()) return { error: 'The provider returned no text.' };
    return { text: result.trim().slice(0, maxMessageLength) };
  } catch {
    return { error: 'Could not complete the request. Check your endpoint, model and connection.' };
  }
}
