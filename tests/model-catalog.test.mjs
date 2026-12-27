import assert from 'node:assert/strict';
import test from 'node:test';
import { listProviderModels, modelSupport } from '../src/providers/model-catalog.ts';
import { contextUsage } from '../src/providers/usage.ts';

test('context meter distinguishes reported tokens from estimates and reads model limits', async t => {
  const models = await catalog(t, [{ id: 'a', context_length: 1000000 }, { id: 'b', context_window: -1 }]);
  assert.deepEqual(models, [{ id: 'a', contextLength: 1000000 }, { id: 'b' }]);
  assert.deepEqual(contextUsage({ total_tokens: 421 }, 'data', 'reply'), { used: 421, estimated: false });
  assert.equal(contextUsage({}, 'data', 'reply').estimated, true);
});

const openAI = 'https://api.openai.com/v1/';
const local = 'http://localhost:4173/v1';

test('Groq speech defaults require the official endpoint and defer to explicit metadata', () => {
  const url = 'https://api.groq.com/openai/v1/';
  for (const id of ['whisper-large-v3', 'whisper-large-v3-turbo']) {
    assert.equal(modelSupport(url, { id }, 'stt').supported, true);
    assert.equal(modelSupport(local, { id }, 'stt'), undefined);
    assert.equal(modelSupport(url, { id, stt: false }, 'stt').supported, false);
  }
  for (const id of ['canopylabs/orpheus-v1-english', 'canopylabs/orpheus-arabic-saudi']) {
    assert.equal(modelSupport(url, { id }, 'tts').supported, true);
    assert.equal(modelSupport(url, { id }, 'stt').supported, false);
  }
});

async function catalog(t, data) {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data }));
  const result = await listProviderModels({ baseUrl: local, apiKey: '' });
  assert.ok(result.models);
  return result.models;
}

test('speech endpoints, explicit flags and vision metadata are independent', async (t) => {
  const models = await catalog(t, [
    { id: 'b', supported_endpoints: ['/v1/audio/speech'], capabilities: { stt: false } },
    { id: 'a', supported_endpoints: ['/audio/transcriptions'], architecture: { input_modalities: ['image'] } },
    { id: 'a', capabilities: { text_to_speech: false } },
  ]);
  assert.deepEqual(models, [
    { id: 'a', imageInput: true, stt: true, tts: false },
    { id: 'b', stt: false, tts: true },
  ]);
});

test('audio chat, malformed flags and suggestive IDs do not establish speech support', async (t) => {
  const [model] = await catalog(t, [{
    id: 'whisper-tts', input_modalities: ['audio'], output_modalities: ['audio'],
    supported_endpoints: ['chat/completions'], capabilities: { stt: 'true', tts: 1 },
  }]);
  assert.equal(modelSupport(local, model, 'stt'), undefined);
  assert.equal(modelSupport(local, model, 'tts'), undefined);
  assert.equal(modelSupport(local, model, 'imageInput').supported, false);
});

test('OpenAI docs are scoped to exact IDs and endpoint; conflicting reports stay unknown', async (t) => {
  const whisper = { id: 'whisper-1' };
  assert.equal(modelSupport(local, whisper, 'stt'), undefined);
  assert.equal(modelSupport(openAI, { id: 'tts-1-custom' }, 'tts'), undefined);
  assert.equal(modelSupport(openAI, whisper, 'stt').supported, true);
  assert.equal(modelSupport(openAI, whisper, 'tts').supported, false);
  assert.equal(modelSupport(openAI, { id: 'gpt-4o-mini-tts' }, 'tts').supported, true);
  assert.equal(modelSupport(openAI, { id: 'gpt-4o-mini' }, 'imageInput').supported, true);
  const [model] = await catalog(t, [
    { ...whisper, stt: true, tts: true }, { ...whisper, stt: false }, { ...whisper, stt: true },
  ]);
  assert.equal(modelSupport(openAI, model, 'stt'), undefined);
  assert.deepEqual(modelSupport(openAI, model, 'tts'), { supported: true, source: 'provider model list' });
});
