import { useEffect, useState } from 'react';
import { maxSpeechAudioBytes, maxSpeechLength } from '../protocol/assistant';
import type { PublicProvider } from '../settings/provider';
import { requestAssistant } from './assistant-client';

export function SpeechOutput({ provider, text }: { provider: PublicProvider['tts']; text: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [audio, setAudio] = useState<Blob>();
  const [audioUrl, setAudioUrl] = useState('');

  useEffect(() => {
    if (!audio) return;
    const url = URL.createObjectURL(audio);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [audio]);

  async function generate() {
    setPending(true);
    setError('');
    try {
      const reply = await requestAssistant({
        type: 'speech', baseUrl: provider.baseUrl, model: provider.model, input: text,
      });
      if ('error' in reply) {
        setError(reply.error);
        return;
      }
      if (!('speechAudio' in reply) || reply.speechAudio.length > Math.ceil(maxSpeechAudioBytes / 3) * 4) {
        setError('OpenTabs did not receive audio it could play.');
        return;
      }
      const bytes = Uint8Array.from(atob(reply.speechAudio), (character) => character.charCodeAt(0));
      setAudio(new Blob([bytes], { type: reply.mimeType }));
    } catch {
      setError('Could not read the generated audio.');
    } finally {
      setPending(false);
    }
  }

  return <div className="space-y-2 text-sm">
    {audioUrl ? <audio src={audioUrl} controls aria-label="Latest reply, AI-generated audio"
      className="w-full" onError={() => setError('Could not play the generated audio.')} />
      : text.length > maxSpeechLength ? <p>This reply is too long to read aloud.</p>
        : <>
          <p className="break-all">Generate AI audio for the latest reply using {provider.baseUrl}.</p>
          <button className="chat-button" type="button" disabled={pending || Boolean(audio)}
            onClick={(event) => { if (event.nativeEvent.isTrusted) void generate(); }}>
            {pending ? 'Generating audio…' : 'Generate speech'}
          </button>
        </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
