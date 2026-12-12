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

export function MicrophoneInput({ provider, disabled, onText }: {
  provider: PublicProvider | null;
  disabled: boolean;
  onText: (text: string) => void;
}) {
  const recorder = useRef<MediaRecorder>(null);
  const recordingTimer = useRef<number>(undefined);
  const mounted = useRef(true);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clip, setClip] = useState<Blob>();
  const [error, setError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(recordingTimer.current);
      const active = recorder.current;
      if (active?.state === 'recording') active.stop();
      active?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function record() {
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
        const audio = new Blob(chunks, { type: mimeType.split(';')[0] });
        if (audio.size && audio.size <= maxAudioBytes) setClip(audio);
        else setError('Record a shorter clip and try again.');
      };
      active.start();
      recorder.current = active;
      recordingTimer.current = window.setTimeout(() => {
        if (active.state === 'recording') active.stop();
      }, 15_000);
      setRecording(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (mounted.current) setError('Could not start the mic. Check this page’s microphone permissions.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function transcribe() {
    if (!clip || !provider?.transcriptionModel) return;
    setBusy(true);
    setError('');
    try {
      const audio = await readRecording(clip);
      const reply = await requestAssistant({
        type: 'transcribe', baseUrl: provider.baseUrl, model: provider.transcriptionModel,
        audio, mimeType: clip.type,
      });
      if (!mounted.current) return;
      if ('text' in reply) {
        onText(reply.text);
        setClip(undefined);
      } else setError('error' in reply ? reply.error : 'Transcription failed.');
    } catch {
      if (mounted.current) setError('Could not read the recording.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const unavailable = !provider?.transcriptionModel || !navigator.mediaDevices || typeof MediaRecorder === 'undefined';
  return (
    <div className="space-y-2 text-sm">
      <button className="chat-button" type="button" disabled={busy || (!recording && (disabled || unavailable || Boolean(clip)))}
        onClick={(event) => {
          if (!event.nativeEvent.isTrusted) return;
          if (recording) recorder.current?.stop();
          else void record();
        }}>
        {recording ? 'Stop recording' : 'Mic'}
      </button>
      {unavailable && <p>{provider?.transcriptionModel ? 'Microphone requires a secure page.' : 'Set a transcription model in Settings to use the mic.'}</p>}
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
