import { browser } from 'wxt/browser';
import { maxAudioBytes, maxMessageLength, type AssistantReply, type AssistantRequest } from '../protocol/assistant';
import { getProviderSettings, providerPermission, publicProvider } from '../settings/provider';

export async function handleProviderRequest(request: AssistantRequest): Promise<AssistantReply> {
  const settings = await getProviderSettings();
  if (request.type === 'provider-info') return { provider: settings ? publicProvider(settings) : null };
  if (!settings) return { error: 'Configure your provider in OpenTabs Settings.' };

  const transcription = request.type === 'transcribe';
  const model = transcription ? settings.transcriptionModel : settings.model;
  if (!model || request.baseUrl !== settings.baseUrl || request.model !== model) {
    return { error: 'Provider settings changed. Review the destination and try again.' };
  }

  if (!await browser.permissions.contains({ origins: [providerPermission(settings.baseUrl)] })) {
    return { error: 'Grant access to the provider by saving its URL in OpenTabs Settings.' };
  }

  const headers = new Headers();
  if (settings.apiKey) headers.set('Authorization', `Bearer ${settings.apiKey}`);
  let body: BodyInit;
  let path: string;

  try {
    if (transcription) {
      const bytes = Uint8Array.from(atob(request.audio), (character) => character.charCodeAt(0));
      if (bytes.length > maxAudioBytes) return { error: 'The recording is too large.' };
      const form = new FormData();
      form.set('file', new Blob([bytes], { type: request.mimeType }), `recording.${request.mimeType.split('/')[1]}`);
      form.set('model', model);
      body = form;
      path = 'audio/transcriptions';
    } else {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify({ model, messages: request.messages });
      path = 'chat/completions';
    }

    const response = await fetch(`${settings.baseUrl}/${path}`, {
      method: 'POST', headers, body, credentials: 'omit', redirect: 'error',
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) return { error: `The provider returned HTTP ${response.status}.` };

    const data = await response.json();
    const result: unknown = transcription ? data?.text : data?.choices?.[0]?.message?.content;
    if (typeof result !== 'string' || !result.trim()) return { error: 'The provider returned no text.' };
    return { text: result.trim().slice(0, maxMessageLength) };
  } catch {
    return { error: 'Could not complete the request. Check your endpoint, model and connection.' };
  }
}
