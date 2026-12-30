import assert from 'node:assert/strict';
import test from 'node:test';
import { listVoices, synthesize } from '../src/providers/speech.ts';
import { ttsPresets } from '../src/providers/speech-presets.ts';
import { sentences, spokenText } from '../src/ui/spoken.ts';
import { localTitle, modelTitle } from '../src/agent/titles.ts';

const mp3 = Uint8Array.from([0x49, 0x44, 0x33, 4]);
const preset = name => { const { baseUrl, model, voices } = ttsPresets.find(item => item.name === name); return { baseUrl, model, voice: voices[0], apiKey: 'fixture' }; };

test('each speech service gets its documented request and only its own key header', async t => {
  let sent, answer;
  t.mock.method(globalThis, 'fetch', async (url, options) => { sent = { url, headers: options.headers, body: JSON.parse(options.body) }; assert.equal(options.redirect, 'error'); return answer(); });
  const audio = () => new Response(mp3);
  const cases = {
    ElevenLabs: [audio, 'https://api.elevenlabs.io/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb?output_format=mp3_44100_128', { text: 'Hi', model_id: 'eleven_flash_v2_5' }],
    Grok: [audio, 'https://api.grok.com/v1/tts', { text: 'Hi', voice_id: 'eve', language: 'auto', speed: 1 }],
    Mistral: [() => Response.json({ audio_data: mp3.toBase64?.() ?? Buffer.from(mp3).toString('base64') }), 'https://api.mistral.ai/v1/audio/speech', { model: 'voxtral-mini-tts-2603' }],
    MiniMax: [() => Response.json({ data: { audio: '49443304' } }), 'https://api.minimax.io/v1/t2a_v2', { output_format: 'hex' }],
    OpenAI: [audio, 'https://api.openai.com/v1/audio/speech', { voice: 'marin', input: 'Hi' }],
  };
  for (const [name, [reply, url, body]] of Object.entries(cases)) {
    answer = reply;
    const result = await synthesize(preset(name), 'Hi');
    assert.equal(sent.url, url);
    assert.equal(sent.headers[name === 'ElevenLabs' ? 'xi-api-key' : 'Authorization'], name === 'ElevenLabs' ? 'fixture' : 'Bearer fixture');
    for (const [key, value] of Object.entries(body)) assert.deepEqual(sent.body[key], value, `${name} ${key}`);
    assert.deepEqual(result, { speechAudio: 'SUQzBA==', mimeType: 'audio/mpeg' }, name);
  }
  answer = () => new Response('<html>', { status: 200 });
  assert.match((await synthesize(preset('OpenAI'), 'Hi')).error, /did not return MP3/);
  answer = () => Response.json({ base_resp: { status_code: 1004 } });
  assert.match((await synthesize(preset('MiniMax'), 'Hi')).error, /did not return audio/);
  answer = () => new Response('{}', { status: 401 });
  assert.match((await synthesize(preset('Grok'), 'Hi')).error, /HTTP 401/);
  assert.deepEqual(await listVoices(preset('Mistral')), []);
});

test('replies are spoken as words, in sentences that fit the service', () => {
  assert.equal(spokenText('**Fares**\n- [IndiGo](https://x.test/a): ₹5,400\n- Air India `6 pm`'), 'Fares. IndiGo: ₹5,400. Air India 6 pm');
  const text = 'One is short. '.repeat(30) + 'word '.repeat(120);
  const parts = sentences(text, 200);
  assert.ok(parts.every(part => part.length <= 200));
  assert.equal(parts.join(' ').replace(/\s+/g, ' ').trim(), text.trim().replace(/\s+/g, ' '));
});

test('a chat gets a title of at most five words', async t => {
  assert.equal(localTitle('can you please find me plane tickets to kolkata for 2 jan'), 'Plane tickets kolkata 2 jan');
  assert.equal(localTitle('hi'), 'Hi');
  const settings = { baseUrl: 'https://x.test/v1', model: 'm', apiKey: '' };
  let content = '<think>hm</think>"Kolkata Flight Search"';
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: { content } }] }));
  assert.equal(await modelTitle(settings, [{ role: 'user', content: 'x' }]), 'Kolkata Flight Search');
  content = 'Sure! I would be glad to help you find the cheapest flights to Kolkata on the second of January.';
  assert.equal(await modelTitle(settings, [{ role: 'user', content: 'x' }]), undefined);
});
