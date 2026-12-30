import { useEffect, useRef, useState } from 'react';
import { maxAudioBytes } from '../protocol/assistant';
import type { PublicProvider } from '../settings/provider';
import { requestAssistant } from './assistant-client';

function readRecording(clip: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const data = reader.result;
      if (typeof data === 'string' && data.includes(',')) resolve(data.slice(data.indexOf(',') + 1));
      else reject(new Error('Invalid recording data.'));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(clip);
  });
}

// Loudness per band for the waveform, and a level for deciding when the user has finished speaking.
function meter(stream: MediaStream) {
  const context = new AudioContext();
  void context.resume().catch(() => {});
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = .55;
  context.createMediaStreamSource(stream).connect(analyser);
  const spectrum = new Uint8Array(analyser.frequencyBinCount);
  const wave = new Uint8Array(analyser.fftSize);
  const bands = new Float32Array(14);
  return {
    running: () => context.state === 'running',
    bands() {
      analyser.getByteFrequencyData(spectrum);
      for (let i = 0; i < bands.length; i++) {
        const from = Math.floor(2 + (i / bands.length) ** 1.6 * 90);
        const to = Math.max(from + 1, Math.floor(2 + ((i + 1) / bands.length) ** 1.6 * 90));
        let sum = 0;
        for (let bin = from; bin < to; bin++) sum += spectrum[bin]!;
        bands[i] = (sum / (to - from) / 255) ** 1.3;
      }
      return bands;
    },
    level() {
      analyser.getByteTimeDomainData(wave);
      return Math.sqrt(wave.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) / wave.length);
    },
    close: () => void context.close().catch(() => {}),
  };
}

export type RecorderState = 'idle' | 'starting' | 'listening' | 'transcribing';
const maxMs = 60_000;
const pauseMs = 1500;
const silentMs = 9000;
// After a reply people need time to read and think.
const followUpMs = 25_000;

export function useRecorder(provider: PublicProvider['stt'] | null, onText: (text: string) => void) {
  const [state, setState] = useState<RecorderState>('idle');
  const [error, setError] = useState('');
  const session = useRef<{ stop: (send: boolean) => void; bands?: () => Float32Array } | undefined>(undefined);
  const callback = useRef(onText);
  callback.current = onText;
  const available = !!provider?.model && !!navigator.mediaDevices && typeof MediaRecorder !== 'undefined';

  useEffect(() => () => session.current?.stop(false), []);

  async function start(followUp = false) {
    if (session.current || !available || !provider) return;
    setError('');
    setState('starting');
    let cancelled = false;
    session.current = { stop: () => { cancelled = true; session.current = undefined; setState('idle'); } };
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch {
      if (cancelled) return;
      session.current = undefined;
      setState('idle');
      setError('The microphone is blocked on this site. Allow it in the address bar, or type instead.');
      return;
    }
    const release = () => stream.getTracks().forEach(track => track.stop());
    if (cancelled) return release();
    const mimeType = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
    if (!mimeType) { release(); session.current = undefined; setState('idle'); setError('This browser cannot record audio here.'); return; }
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    let sound: ReturnType<typeof meter> | undefined;
    try { sound = meter(stream); } catch { /* The waveform then moves on its own and the user taps to send. */ }
    const started = performance.now();
    let floor = .012;
    let spoke = 0;
    let heard = 0;
    let send = false;
    const timer = setInterval(() => {
      const now = performance.now();
      if (now - started > maxMs) return stop(true);
      if (!sound?.running()) return;
      const level = sound.level();
      if (level > Math.max(.018, floor * 2.6)) { spoke += 60; heard = now; }
      else floor += (level - floor) * .04;
      if (spoke >= 240 && now - heard > pauseMs) stop(true);
      else if (spoke < 240 && now - started > (followUp ? followUpMs : silentMs)) { if (!followUp) setError('I did not hear anything. Tap to try again.'); stop(false); }
    }, 60);
    function stop(deliver: boolean) {
      if (recorder.state !== 'recording') return;
      send = deliver;
      clearInterval(timer);
      recorder.stop();
    }
    recorder.ondataavailable = event => chunks.push(event.data);
    recorder.onstop = () => {
      clearInterval(timer);
      sound?.close();
      release();
      session.current = undefined;
      if (!send) return setState('idle');
      const audio = new Blob(chunks, { type: mimeType.split(';')[0] });
      if (!audio.size || audio.size > maxAudioBytes) { setState('idle'); setError('That recording was too long. Try a shorter one.'); return; }
      void transcribe(audio);
    };
    recorder.start();
    session.current = { stop, ...(sound && { bands: () => sound.bands() }) };
    setState('listening');
  }

  async function transcribe(audio: Blob) {
    setState('transcribing');
    try {
      const reply = await requestAssistant({ type: 'transcribe', baseUrl: provider!.baseUrl, model: provider!.model,
        audio: await readRecording(audio), mimeType: audio.type });
      if ('text' in reply && reply.text.trim()) callback.current(reply.text.trim());
      else setError('error' in reply ? reply.error : 'I could not make that out. Tap to try again.');
    } catch { setError('Could not read the recording. Tap to try again.'); }
    setState('idle');
  }

  return { state, error, available, start, clearError: () => setError(''),
    stop: (send: boolean) => session.current?.stop(send), bands: () => session.current?.bands?.() };
}
