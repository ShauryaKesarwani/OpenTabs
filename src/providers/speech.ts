import { z } from '../protocol/schema.ts';
import { maxSpeechAudioBytes, type AssistantReply } from '../protocol/assistant.ts';
import { readProviderBytes } from './openai-http.ts';
import { googleSpeech } from './google-speech.ts';
import { elevenlabs, google, groq, groqVoice, minimax, mistral, ttsPreset, xai } from './speech-presets.ts';

export type Voice = { baseUrl: string; apiKey: string; model: string; voice?: string; speed?: number };
type Call = { path: string; body: unknown; headers?: Record<string, string>; read?: (json: unknown) => Uint8Array<ArrayBuffer> };

const clamp = (value = 1, low: number, high: number) => Math.min(high, Math.max(low, value));

// Request formats from each service's own documentation:
// elevenlabs.io/docs/api-reference/text-to-speech/convert · docs.x.ai (text to speech)
// docs.mistral.ai/api/endpoint/audio/speech · platform.minimax.io/docs/api-reference/speech-t2a-http
function call({ baseUrl, apiKey, model, voice, speed }: Voice, input: string): Call {
  const chosen = voice || (baseUrl === groq ? groqVoice(model) : ttsPreset(baseUrl, model)?.voices[0]) || 'alloy';
  switch (baseUrl) {
    case elevenlabs: return { path: `text-to-speech/${encodeURIComponent(chosen)}?output_format=mp3_44100_128`, headers: { 'xi-api-key': apiKey },
      body: { text: input, model_id: model, ...(speed && speed !== 1 && { voice_settings: { speed: clamp(speed, .7, 1.2) } }) } };
    case xai: return { path: 'tts', body: { text: input, voice_id: chosen, language: 'auto', speed: clamp(speed, .7, 1.5) } };
    case mistral: return { path: 'audio/speech', body: { model, input, voice_id: chosen, response_format: 'mp3' },
      read: json => Uint8Array.from(atob(z.object({ audio_data: z.string() }).parse(json).audio_data), c => c.charCodeAt(0)) };
    case minimax: return { path: 't2a_v2', body: { model, text: input, stream: false, language_boost: 'auto', output_format: 'hex',
      voice_setting: { voice_id: chosen, speed: clamp(speed, .5, 2), vol: 1, pitch: 0 },
      audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 } },
      read: json => Uint8Array.from(z.object({ data: z.object({ audio: z.string().regex(/^(?:[\da-f]{2})+$/i) }) }).parse(json).data.audio.match(/../g)!, pair => parseInt(pair, 16)) };
    case groq: return { path: 'audio/speech', body: { model, input, voice: chosen, response_format: 'wav' } };
    default: return { path: 'audio/speech', body: { model, input, voice: chosen, response_format: 'mp3', ...(speed && speed !== 1 && { speed: clamp(speed, .25, 4) }) } };
  }
}

const authorization = ({ baseUrl, apiKey }: Voice): Record<string, string> =>
  !apiKey ? {} : baseUrl === elevenlabs ? { 'xi-api-key': apiKey } : { Authorization: `Bearer ${apiKey}` };

export async function synthesize(voice: Voice, input: string): Promise<AssistantReply> {
  if (voice.baseUrl === google) return googleSpeech({ type: 'speech', baseUrl: google, model: voice.model, input }, voice.apiKey, voice.voice);
  const { path, body, read } = call(voice, input);
  const response = await fetch(`${voice.baseUrl}/${path}`, {
    method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(45_000),
    headers: { 'Content-Type': 'application/json', ...authorization(voice) }, body: JSON.stringify(body),
  });
  const { hostname } = new URL(voice.baseUrl);
  if (!response.ok) return { error: `${hostname} returned HTTP ${response.status}. Check the key, model and voice in Settings → Voice.` };
  let bytes = await readProviderBytes(response, maxSpeechAudioBytes * (read ? 2 : 1) + 10_000);
  if (read) {
    try { bytes = read(JSON.parse(new TextDecoder().decode(bytes))); }
    catch { return { error: `${hostname} did not return audio. Check the voice and your credit.` }; }
  }
  // Trust the bytes, not the label: several services answer with a generic type.
  const wav = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  const mp3 = (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0);
  if (!wav && !mp3) return { error: 'The provider did not return MP3 or WAV audio.' };
  if (bytes.length > maxSpeechAudioBytes) return { error: 'The spoken reply was too large.' };
  return { speechAudio: bytes.toBase64(), mimeType: wav ? 'audio/wav' : 'audio/mpeg' };
}

const named = z.object({ voices: z.array(z.object({ voice_id: z.string().max(200), name: z.string().max(200).nullish() })) });

// Only services with a documented list. Others take a typed voice.
export async function listVoices(voice: Voice): Promise<{ id: string; name: string }[]> {
  const url = voice.baseUrl === elevenlabs ? 'https://api.elevenlabs.io/v2/voices?page_size=100' : voice.baseUrl === xai ? `${xai}/tts/voices` : undefined;
  if (!url) return [];
  const response = await fetch(url, { headers: authorization(voice), credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`The service returned HTTP ${response.status}.`);
  const { voices } = named.parse(JSON.parse(new TextDecoder().decode(await readProviderBytes(response, 4_000_000))));
  return voices.map(({ voice_id: id, name }) => ({ id, name: name || id }));
}
