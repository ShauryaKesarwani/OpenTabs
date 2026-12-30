import { z } from '../protocol/schema.ts';
import { maxSpeechAudioBytes, type AssistantReply, type AssistantRequest } from '../protocol/assistant.ts';
import { google } from './speech-presets.ts';
import { readProviderBytes } from './openai-http.ts';

const result = z.object({ steps: z.array(z.object({
  type: z.string(), content: z.unknown(),
})) });
const parts = z.array(z.object({ type: z.string(), data: z.string().optional(), text: z.string().optional() }));

export async function googleSpeech(request: Extract<AssistantRequest, { type: 'speech' | 'transcribe' }>,
  key: string, voice = 'Kore'): Promise<AssistantReply> {
  const payload = request.type === 'speech' ? {
    input: [{ type: 'user_input', content: [{ type: 'text', text: request.input }] }],
    response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice }] },
  } : {
    input: [{ type: 'text', text: 'Transcribe the recording verbatim. Return only the transcript.' },
      { type: 'audio', mime_type: request.mimeType, data: request.audio }],
  };
  const response = await fetch(`${google}/interactions`, {
    method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(45000),
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20' },
    body: JSON.stringify({ model: request.model, store: false, ...payload }),
  });
  if (!response.ok) return { error: `Gemini returned HTTP ${response.status}. Check the key and speech model.` };
  const json = new TextDecoder().decode(await readProviderBytes(response, 6_000_000));
  const output = result.parse(JSON.parse(json)).steps.findLast(item => item.type === 'model_output');
  const content = parts.parse(output?.content);
  if (request.type === 'transcribe') {
    const text = content.filter(item => item.type === 'text').map(item => item.text).join('').trim();
    return text ? { text: text.slice(0,8000) } : { error: 'Gemini returned no transcript.' };
  }
  const audio = content.find(item => item.type === 'audio')?.data;
  if (!audio || audio.length > Math.ceil(maxSpeechAudioBytes / 3) * 4 || !audio.startsWith('UklGR')) {
    return { error: 'Expected a WAV reply under 4 MB. Try a shorter message.' };
  }
  return { speechAudio: audio, mimeType: 'audio/wav' };
}
