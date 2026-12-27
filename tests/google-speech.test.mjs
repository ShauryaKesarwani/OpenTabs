import assert from 'node:assert/strict';
import test from 'node:test';
import { googleSpeech } from '../src/providers/google-speech.ts';
import { google } from '../src/providers/speech-presets.ts';

test('Gemini speech uses stateless interactions on the official endpoint and reads only model output', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, `${google}/interactions`);
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['x-goog-api-key'], 'fixture');
    const body = JSON.parse(options.body);
    assert.equal(body.store, false);
    const speech = body.response_format?.type === 'audio';
    if (!speech) assert.equal(body.input[1].mime_type, 'audio/webm');
    const content = speech ? [{ type: 'audio', data: 'UklGRg==' }] : [{ type: 'text', text: 'hello' }];
    return Response.json({ steps: [{ type: 'user_input', content: [] }, { type: 'model_output', content }] });
  });
  const stt = await googleSpeech({ type: 'transcribe', model: 'gemini-helium', baseUrl: google,
    audio: 'YQ==', mimeType: 'audio/webm' }, 'fixture');
  assert.equal(stt.text, 'hello');
  const tts = await googleSpeech({ type: 'speech', model: 'gemini-3.8-flash-tts', baseUrl: google,
    input: 'Hello' }, 'fixture');
  assert.equal(tts.mimeType, 'audio/wav');
});
