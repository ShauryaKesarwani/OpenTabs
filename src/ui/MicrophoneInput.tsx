import { useEffect, useRef, useState } from 'react';
import { maxAudioBytes } from '../protocol/assistant';
import type { PublicProvider } from '../settings/provider';
import { requestAssistant } from './assistant-client';

function readRecording(clip: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const data = reader.result;
      if (typeof data !== 'string' || !data.includes(',')) {
        reject(new Error('Invalid recording data.'));
        return;
      }
      resolve(data.slice(data.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(clip);
  });
}

export function MicrophoneInput({ provider, disabled, onText, onRecording, onSend, mode }: {
  provider: PublicProvider['stt'] | null;
  disabled: boolean;
  onText: (text: string) => void;
  onRecording: (active: boolean) => void;
  onSend: (text: string) => void;
  mode: string;
}) {
  const recorder = useRef<MediaRecorder>(null);
  const recordingTimer = useRef<number>(undefined);
  const finish = useRef<'review' | 'send' | 'cancel'>('review');
  const mounted = useRef(true);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clip, setClip] = useState<Blob>();
  const [error, setError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      onRecording(false);
      window.clearTimeout(recordingTimer.current);
      const active = recorder.current;
      if (active?.state === 'recording') active.stop();
      active?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function record() {
    finish.current = 'review';
    setError('');
    setClip(undefined);
    setBusy(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const mimeType = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4']
        .find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('Unsupported audio format');
      const active = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      active.ondataavailable = (event) => chunks.push(event.data);
      active.onstop = () => {
        window.clearTimeout(recordingTimer.current);
        active.stream.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        if (!mounted.current) return;
        setRecording(false);
        onRecording(false);
        if (finish.current === 'cancel') return;
        const audio = new Blob(chunks, { type: mimeType.split(';')[0] });
        if (audio.size && audio.size <= maxAudioBytes) {
          setClip(audio);
          if (finish.current === 'send') void transcribe(audio, true);
        }
        else setError('Record a shorter clip and try again.');
      };
      active.start();
      recorder.current = active;
      recordingTimer.current = window.setTimeout(() => {
        if (active.state === 'recording') active.stop();
      }, 15_000);
      setRecording(true);
      onRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (mounted.current) setError('Could not start the mic. Check this page’s microphone permissions.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function transcribe(recording = clip, send = false) {
    if (!recording || !provider?.model) return;
    setBusy(true);
    setError('');
    try {
      const audio = await readRecording(recording);
      const reply = await requestAssistant({
        type: 'transcribe', baseUrl: provider.baseUrl, model: provider.model,
        audio, mimeType: recording.type,
      });
      if (!mounted.current) return;
      if ('text' in reply) {
        if (send) onSend(reply.text);
        else onText(reply.text);
        setClip(undefined);
      } else setError('error' in reply ? reply.error : 'Transcription failed.');
    } catch {
      if (mounted.current) setError('Could not read the recording.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const unavailable = !provider?.model || !navigator.mediaDevices || typeof MediaRecorder === 'undefined';
  return (
    <div className="voice-input space-y-2 text-sm">
      {recording && <div role="status" className="voice-status">
        <div aria-hidden="true" className="voice-wave">
          {[6, 13, 9, 17, 11, 24, 14, 22, 10, 27, 15, 9, 19, 12, 7, 12, 5].map((height, index) =>
            <i key={index} style={{ height, animationDelay: `${-index * 113}ms` }} />)}
        </div>
        Listening. Tap the orb to send.
        <small>Transcribe via {provider && new URL(provider.baseUrl).hostname} · {mode}</small>
      </div>}
      {recording && <div className="voice-options">
        <button type="button" aria-label="Discard recording" onClick={() => {
          finish.current = 'cancel';
          recorder.current?.stop();
        }}>■</button>
        <button type="button" aria-label="Review recording before transcription" onClick={() => recorder.current?.stop()}>⌨</button>
      </div>}
      <button className={recording ? 'voice-orb' : 'chat-button'} type="button" disabled={busy || (!recording && (disabled || unavailable || Boolean(clip)))}
        onClick={(event) => {
          if (!event.nativeEvent.isTrusted) return;
          if (recording) {
            finish.current = 'send';
            recorder.current?.stop();
          }
          else void record();
        }}>
        {recording ? <span className="sr-only">Stop recording</span> : 'Mic'}
      </button>
      {unavailable && <p>{provider?.model ? 'Microphone requires a secure page.' : 'Set a transcription model in Settings to use the mic.'}</p>}
      {clip && <div className="space-y-2">
        <p className="break-all">Send this recording to {provider?.baseUrl} for transcription?</p>
        <div className="flex gap-2">
          <button className="chat-button" type="button" disabled={busy || disabled}
            onClick={(event) => { if (event.nativeEvent.isTrusted) void transcribe(); }}>Transcribe</button>
          <button className="chat-button" type="button" disabled={busy} onClick={() => setClip(undefined)}>Discard</button>
        </div>
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
