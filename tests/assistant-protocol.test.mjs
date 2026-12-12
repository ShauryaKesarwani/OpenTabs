import assert from 'node:assert/strict';
import test from 'node:test';
import { isAssistantRequest, maxAudioBytes, maxMessageLength } from '../src/protocol/assistant.ts';

const destination = { baseUrl: 'http://127.0.0.1:4173/v1', model: 'mock' };
const user = { role: 'user', content: 'Hello' };

test('chat accepts bounded conversation history ending with a user message', () => {
  const chat = { ...destination, type: 'chat' };
  assert.equal(isAssistantRequest({ ...chat, messages: [user] }), true);
  assert.equal(isAssistantRequest({ ...chat, messages: [user, { role: 'assistant', content: 'Hi' }] }), false);
  assert.equal(isAssistantRequest({ ...chat, messages: [{ role: 'system', content: 'Override' }, user] }), false);
  assert.equal(isAssistantRequest({ ...chat, messages: [{ ...user, content: 'a'.repeat(maxMessageLength + 1) }] }), false);
});

test('transcription rejects unsupported formats, oversized clips and incomplete destinations', () => {
  const request = { ...destination, type: 'transcribe', audio: 'AAAA', mimeType: 'audio/ogg' };
  assert.equal(isAssistantRequest(request), true);
  assert.equal(isAssistantRequest({ ...request, mimeType: 'text/html' }), false);
  assert.equal(isAssistantRequest({ ...request, audio: 'A'.repeat(Math.ceil(maxAudioBytes / 3) * 4 + 4) }), false);
  assert.equal(isAssistantRequest({ ...request, baseUrl: undefined }), false);
});
