import { useEffect, useRef, useState } from 'react';
import type { PublicProvider } from '../settings/provider';
import { SpeakerIcon, StopIcon } from './icons';
import { speak } from './speaker';

export function SpeechOutput({ provider, text }: { provider: PublicProvider['tts']; text: string }) {
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const speech = useRef<AbortController>(undefined);
  useEffect(() => () => speech.current?.abort(), []);

  async function toggle() {
    speech.current?.abort();
    if (playing) return setPlaying(false);
    const { signal } = speech.current = new AbortController();
    setError('');
    setPlaying(true);
    try { await speak(text, provider, signal); }
    catch (reason) { if (!signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not read the reply aloud.'); }
    if (speech.current.signal === signal) setPlaying(false);
  }

  return <div className="speech">
    <button className="button" type="button" onClick={event => { if (event.nativeEvent.isTrusted) void toggle(); }}>
      {playing ? <StopIcon /> : <SpeakerIcon />}{playing ? 'Stop' : 'Read aloud'}
    </button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
