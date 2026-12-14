import assert from 'node:assert/strict';
import test from 'node:test';
import { isAssistantRequest, maxAudioBytes, maxMessageLength, maxSpeechLength } from '../src/protocol/assistant.ts';
import { hasDemoSnapshot, isDemoFixture } from '../src/protocol/demo-form.ts';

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

test('speech accepts a bounded reply for the chosen model and destination', () => {
  const request = { ...destination, type: 'speech', input: 'Hello' };
  assert.equal(isAssistantRequest(request), true);
  assert.equal(isAssistantRequest({ ...request, input: ' ' }), false);
  assert.equal(isAssistantRequest({ ...request, input: 'a'.repeat(maxSpeechLength + 1) }), false);
  assert.equal(isAssistantRequest({ ...request, model: null }), false);
});

test('demo tools accept only the fixture URL and a content-generated snapshot token', () => {
  assert.equal(isDemoFixture('http://127.0.0.1:4173/opentabs-fixture.html'), true);
  assert.equal(isDemoFixture('http://localhost:4173/opentabs-fixture.html?demo=1'), true);
  assert.equal(isDemoFixture('http://localhost:4174/opentabs-fixture.html'), false);
  assert.equal(isDemoFixture('http://localhost:4173/another-page'), false);
  assert.equal(isDemoFixture('http://localhost.example:4173/opentabs-fixture.html'), false);
  assert.equal(hasDemoSnapshot({ snapshot: crypto.randomUUID() }), true);
  assert.equal(hasDemoSnapshot({ snapshot: 'not-a-snapshot' }), false);
});
