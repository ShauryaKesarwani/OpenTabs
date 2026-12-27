import type { PublicProvider } from '../settings/provider';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export const maxMessages = 16;
export const maxMessageLength = 8000;
export const maxAudioBytes = 1_000_000;
export const maxSpeechLength = 4096;
export const maxSpeechAudioBytes = 4_000_000;

export const openAssistantMessage = { type: 'open-assistant' } as const;

export type AssistantRequest =
  | { type: 'provider-info' }
  | { type: 'chat'; baseUrl: string; model: string; messages: ChatMessage[] }
  | { type: 'transcribe'; baseUrl: string; model: string; audio: string; mimeType: string }
  | { type: 'speech'; baseUrl: string; model: string; input: string };

export type AssistantReply =
  | { provider: PublicProvider | null }
  | { text: string }
  | { speechAudio: string; mimeType: 'audio/mpeg' | 'audio/wav' }
  | { error: string };

export function isAssistantRequest(value: unknown): value is AssistantRequest {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  if (value.type === 'provider-info') return true;
  if (!('baseUrl' in value) || typeof value.baseUrl !== 'string' || value.baseUrl.length > 2048 ||
      !('model' in value) || typeof value.model !== 'string' || value.model.length > 200) return false;

  if (value.type === 'chat' && 'messages' in value && Array.isArray(value.messages)) {
    return value.messages.length > 0 && value.messages.length <= maxMessages &&
      value.messages.at(-1)?.role === 'user' &&
      value.messages.every((item: unknown) => item !== null && typeof item === 'object' &&
        'role' in item && (item.role === 'user' || item.role === 'assistant') &&
        'content' in item && typeof item.content === 'string' &&
        item.content.trim().length > 0 && item.content.length <= maxMessageLength);
  }

  if (value.type === 'speech') {
    return 'input' in value && typeof value.input === 'string' &&
      value.input.trim().length > 0 && value.input.length <= maxSpeechLength;
  }

  return value.type === 'transcribe' && 'audio' in value && typeof value.audio === 'string' &&
    value.audio.length > 0 && value.audio.length <= Math.ceil(maxAudioBytes / 3) * 4 &&
    'mimeType' in value && typeof value.mimeType === 'string' &&
    ['audio/ogg', 'audio/webm', 'audio/mp4'].includes(value.mimeType);
}
