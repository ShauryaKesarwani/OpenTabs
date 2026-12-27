import type { ProviderEndpoint } from '../../src/settings/provider';
import { groq } from '../../src/providers/speech-presets';

const presets = [
  ['OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini'],
  ['Groq', groq, ''],
  ['Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', ''],
  ['OpenRouter', 'https://openrouter.ai/api/v1', ''],
  ['FreeInference', 'https://freeinference.org/v1', ''],
  ['Ollama', 'http://localhost:11434/v1', ''],
  ['Custom endpoint', '', ''],
] as const;

export function ChatPresets({ url, choose }: {
  url: string; choose: (value: ProviderEndpoint & { model: string }) => void;
}) {
  const current = presets.find(item => item[1] === url.trim().replace(/\/+$/, '')) ?? presets.at(-1);
  return <div className="provider-list" role="group" aria-label="Provider presets">
    {presets.map(item => <button key={item[0]} type="button" aria-pressed={current === item}
      onClick={() => { if (current !== item) choose({ baseUrl: item[1], apiKey: '', model: item[2] }); }}>
      {item[0]}
    </button>)}
  </div>;
}
