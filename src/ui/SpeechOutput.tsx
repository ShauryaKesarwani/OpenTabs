import { useEffect, useState } from 'react';
import { maxSpeechAudioBytes, maxSpeechLength } from '../protocol/assistant';
import type { PublicProvider } from '../settings/provider';
import { requestAssistant } from './assistant-client';
import { SpeakerIcon } from './icons';

export function SpeechOutput({ provider, text }: { provider: PublicProvider['tts']; text: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  async function generate() {
    setPending(true);
    setError('');
    try {
      const reply = await requestAssistant({ type: 'speech', baseUrl: provider.baseUrl, model: provider.model, input: text });
      if ('error' in reply) return setError(reply.error);
      if (!('speechAudio' in reply) || reply.speechAudio.length > Math.ceil(maxSpeechAudioBytes / 3) * 4) {
        return setError('OpenTabs did not receive audio it could play.');
      }
      const bytes = Uint8Array.from(atob(reply.speechAudio), character => character.charCodeAt(0));
      setAudioUrl(URL.createObjectURL(new Blob([bytes], { type: reply.mimeType })));
    } catch {
      setError('Could not read the generated audio.');
    } finally {
      setPending(false);
    }
  }

  if (text.length > maxSpeechLength) return null;
  return <div className="speech">
    {audioUrl ? <audio src={audioUrl} controls autoPlay aria-label="Latest reply, AI-generated audio"
      onError={() => setError('Could not play the generated audio.')} />
      : <button className="button" type="button" disabled={pending} title={`AI voice from ${new URL(provider.baseUrl).hostname}`}
        onClick={event => { if (event.nativeEvent.isTrusted) void generate(); }}>
        <SpeakerIcon />{pending ? 'Preparing…' : 'Read aloud'}
      </button>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
