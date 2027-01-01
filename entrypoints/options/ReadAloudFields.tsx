import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { listVoices, synthesize } from '../../src/providers/speech';
import { browserVoice, ttsPreset, ttsPresets } from '../../src/providers/speech-presets';
import { providerPermission, speechProvider, type ProviderSettings, type SpeechSettings } from '../../src/settings/provider';
import { getSpeakReplies, type SpeakReplies } from '../../src/settings/preferences';
import { deviceVoices, playSpeech, speak } from '../../src/ui/speaker';
import { EndpointFields } from './EndpointFields';

const sample = 'Hi, this is how I sound when I read a reply.';

export function ReadAloudFields({ values, onChange }: { values: ProviderSettings; onChange: (tts: SpeechSettings) => void }) {
  const { tts } = values;
  const endpoint = speechProvider(values, 'tts');
  const device = tts.model === browserVoice;
  const preset = ttsPreset(endpoint.baseUrl, tts.model);
  const [voices, setVoices] = useState<{ id: string; name: string }[]>([]);
  const [replies, setReplies] = useState<SpeakReplies>('voice');
  const [status, setStatus] = useState('');
  const playing = useRef<AbortController>(undefined);

  useEffect(() => { void getSpeakReplies().then(setReplies); return () => playing.current?.abort(); }, []);
  useEffect(() => {
    setVoices([]);
    if (device) void deviceVoices().then(list => setVoices(list.map(item => ({ id: item.voiceURI, name: `${item.name} (${item.lang})${item.localService ? '' : ' · online'}` }))));
  }, [device, endpoint.baseUrl]);

  function choose(next: typeof ttsPresets[number]) {
    setStatus('');
    const { baseUrl, model } = next;
    onChange({ model, ...(next.voices[0] && { voice: next.voices[0] }), ...(tts.speed && { speed: tts.speed }),
      separateEndpoint: !baseUrl || values.baseUrl.replace(/\/+$/, '') === baseUrl ? null
        : tts.separateEndpoint?.baseUrl === baseUrl ? tts.separateEndpoint : { baseUrl, apiKey: '' } });
  }
  const allowed = () => browser.permissions.request({ origins: [providerPermission(endpoint.baseUrl)] });

  async function load() {
    setStatus('Loading voices…');
    try {
      if (!await allowed()) return setStatus('Access was declined.');
      const list = await listVoices({ ...endpoint, apiKey: endpoint.apiKey.trim() });
      setVoices(list);
      setStatus(list.length ? `Found ${list.length} voices.` : 'No voices were listed.');
    } catch (error) { setStatus(error instanceof Error && error.message.startsWith('The service') ? error.message : 'Could not load voices. Check the key.'); }
  }

  async function test() {
    playing.current?.abort();
    const { signal } = playing.current = new AbortController();
    setStatus('Preparing…');
    try {
      if (device) {
        setStatus('');
        return await speak(sample, endpoint, signal);
      }
      if (!await allowed()) return setStatus('Access was declined.');
      const reply = await synthesize({ ...endpoint, apiKey: endpoint.apiKey.trim() }, sample);
      if (!('speechAudio' in reply)) return setStatus('error' in reply ? reply.error : 'No audio was returned.');
      setStatus('');
      await playSpeech([sample], async () => Uint8Array.from(atob(reply.speechAudio), c => c.charCodeAt(0)).buffer, signal);
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not play this voice.'); }
  }

  const options = voices.length ? voices : (preset?.voices ?? []).map(id => ({ id, name: id }));
  return <fieldset id="tts" className="grid gap-2">
    <legend className="px-1 font-semibold">Read aloud</legend>
    <div className="flex flex-wrap gap-2">
      {ttsPresets.map(item => <button key={item.name} type="button" aria-pressed={item === preset} onClick={() => choose(item)}>{item.name}</button>)}
      <button type="button" aria-pressed={!preset} onClick={() => onChange({ model: preset ? '' : tts.model, separateEndpoint: tts.separateEndpoint ?? { baseUrl: '', apiKey: '' } })}>Custom</button>
    </div>
    <p>{preset?.note ?? 'Any server with an OpenAI-compatible audio/speech endpoint. This also covers local engines such as Piper or Kokoro behind a server on localhost.'}</p>
    {!device && <>
      {!preset && <label className="flex items-center gap-2">
        <input type="checkbox" checked={!tts.separateEndpoint} onChange={event => onChange({ ...tts, separateEndpoint: event.target.checked ? null : { baseUrl: '', apiKey: '' } })} />
        Use the chat provider’s URL and API key
      </label>}
      {tts.separateEndpoint && <EndpointFields value={tts.separateEndpoint} fixed={!!preset} onChange={separateEndpoint => onChange({ ...tts, separateEndpoint })} />}
      <label className="grid gap-1">Speech model ID
        <input value={tts.model} maxLength={200} autoComplete="off" spellCheck={false} onChange={event => onChange({ ...tts, model: event.target.value })} />
      </label>
    </>}
    <label className="grid gap-1">Voice
      {device || voices.length ? <select value={tts.voice ?? ''} onChange={event => onChange({ ...tts, voice: event.target.value })}>
        <option value="">Automatic</option>
        {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select> : <>
        <input list="tts-voices" value={tts.voice ?? ''} maxLength={200} autoComplete="off" spellCheck={false} placeholder="Voice name or ID"
          onChange={event => onChange({ ...tts, voice: event.target.value.trim() })} />
        <datalist id="tts-voices">{options.map(item => <option key={item.id} value={item.id} />)}</datalist>
      </>}
    </label>
    {device && voices.some(item => item.name.endsWith('online')) && <p>Voices marked online send the text to your browser’s maker.</p>}
    <label className="grid gap-1">Speed: {(tts.speed ?? 1).toFixed(1)}×
      <input type="range" min={.7} max={1.5} step={.1} value={tts.speed ?? 1} onChange={event => onChange({ ...tts, speed: Number(event.target.value) })} />
    </label>
    {!device && <p>The browser may ask for access to the speech endpoint to list its voices or send sample text for playback.</p>}
    <div className="flex flex-wrap gap-2">
      {preset?.listed && <button type="button" onClick={() => void load()}>Load voices</button>}
      <button type="button" onClick={() => void test()}>Hear it</button>
    </div>
    <label className="grid gap-1">Speak replies
      <select value={replies} onChange={event => {
        setReplies(event.target.value as SpeakReplies);
        void browser.storage.local.set({ speakReplies: event.target.value }).catch(() => setStatus('Could not save this setting.'));
      }}>
        <option value="voice">When I talk</option>
        <option value="always">Always</option>
        <option value="never">Never</option>
      </select>
    </label>
    {status && <p role="status">{status}</p>}
  </fieldset>;
}
