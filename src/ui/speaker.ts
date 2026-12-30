import { maxSpeechAudioBytes } from '../protocol/assistant';
import { browserVoice, ttsPreset } from '../providers/speech-presets';
import type { PublicProvider } from '../settings/provider';
import { requestAssistant } from './assistant-client';
import { sentences, spokenText } from './spoken';

export type Tts = PublicProvider['tts'];

export async function deviceVoices(): Promise<SpeechSynthesisVoice[]> {
  const now = speechSynthesis.getVoices();
  if (now.length) return now;
  await new Promise<void>(resolve => {
    const timer = setTimeout(resolve, 800);
    speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(timer); resolve(); }, { once: true });
  });
  return speechSynthesis.getVoices();
}

async function onDevice(parts: string[], { voice, speed }: Pick<Tts, 'voice' | 'speed'>, signal: AbortSignal) {
  if (!('speechSynthesis' in window)) throw new Error('This browser has no voices. Choose a speech service in Settings → Voice.');
  const voices = await deviceVoices();
  const language = navigator.language.slice(0, 2);
  // Voices that run on this device come first. The others send the text to the browser maker.
  const chosen = voices.find(item => item.voiceURI === voice) ?? voices.find(item => item.localService && item.default) ??
    voices.find(item => item.localService && item.lang.startsWith(language)) ?? voices.find(item => item.localService);
  if (!chosen) throw new Error('No voice is installed on this device. Choose a speech service in Settings → Voice.');
  for (const part of parts) {
    if (signal.aborted) return;
    await new Promise<void>((resolve, reject) => {
      const say = new SpeechSynthesisUtterance(part);
      say.voice = chosen;
      say.lang = chosen.lang;
      say.rate = speed ?? 1;
      const stop = () => { speechSynthesis.cancel(); resolve(); };
      signal.addEventListener('abort', stop, { once: true });
      const done = (finish: () => void) => { signal.removeEventListener('abort', stop); clearTimeout(limit); finish(); };
      // Some engines drop the end event.
      const limit = setTimeout(() => done(resolve), 4000 + part.length * 160);
      say.onend = () => done(resolve);
      say.onerror = event => done(() => ['interrupted', 'canceled'].includes(event.error) ? resolve()
        : reject(new Error(event.error === 'not-allowed' ? 'Click the page once so OpenTabs may speak here.' : 'This device could not read the reply aloud.')));
      speechSynthesis.speak(say);
    });
  }
}

// Web Audio plays inside the extension, so a page's media rules cannot block it.
export async function playSpeech(parts: string[], load: (part: string) => Promise<ArrayBuffer>, signal: AbortSignal) {
  const context = new AudioContext();
  try {
    await Promise.race([context.resume(), new Promise(resolve => setTimeout(resolve, 600))]);
    if (context.state !== 'running') throw new Error('Click the page once so OpenTabs may speak here.');
    let next = load(parts[0]!);
    for (let i = 0; i < parts.length; i++) {
      const buffer = await context.decodeAudioData(await next);
      if (signal.aborted) return;
      if (i + 1 < parts.length) {
        next = load(parts[i + 1]!);
        next.catch(() => {});
      }
      await new Promise<void>(resolve => {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        source.onended = () => resolve();
        signal.addEventListener('abort', () => { source.stop(); resolve(); }, { once: true });
        source.start();
      });
      if (signal.aborted) return;
    }
  } finally {
    void context.close().catch(() => {});
  }
}

export async function speak(text: string, tts: Tts, signal: AbortSignal) {
  const parts = sentences(spokenText(text).slice(0, 4000), ttsPreset(tts.baseUrl, tts.model)?.limit ?? 1500);
  if (!parts.length) return;
  if (tts.model === browserVoice) return onDevice(parts, tts, signal);
  return playSpeech(parts, async part => {
    const reply = await requestAssistant({ type: 'speech', baseUrl: tts.baseUrl, model: tts.model, input: part });
    if ('error' in reply) throw new Error(reply.error);
    if (!('speechAudio' in reply) || reply.speechAudio.length > Math.ceil(maxSpeechAudioBytes / 3) * 4) throw new Error('OpenTabs did not receive audio it could play.');
    return Uint8Array.from(atob(reply.speechAudio), character => character.charCodeAt(0)).buffer;
  }, signal);
}
