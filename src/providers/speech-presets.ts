export const groq = 'https://api.groq.com/openai/v1';
export const google = 'https://generativelanguage.googleapis.com/v1beta';
export const openai = 'https://api.openai.com/v1';
export const elevenlabs = 'https://api.elevenlabs.io/v1';
export const xai = 'https://api.grok.com/v1';
export const mistral = 'https://api.mistral.ai/v1';
export const minimax = 'https://api.minimax.io/v1';

// The voices of the browser and operating system. Nothing to set up and no key.
export const browserVoice = 'browser';

export const sttPresets = [
  { name: 'Groq', baseUrl: groq, model: 'whisper-large-v3-turbo' },
  { name: 'OpenAI', baseUrl: openai, model: 'gpt-transcribe' },
  { name: 'Google Gemini', baseUrl: google, model: 'gemini-helium' },
] as const;

export type TtsPreset = { name: string; note: string; baseUrl?: string; model: string; voices: readonly string[]; limit: number; listed?: boolean };
export const ttsPresets: readonly TtsPreset[] = [
  { name: 'This device', note: 'Free, no key. Uses the voices of your browser and system.', model: browserVoice, voices: [], limit: 220 },
  { name: 'ElevenLabs', note: 'Very natural. Load your voices to pick one by name.', baseUrl: elevenlabs, model: 'eleven_flash_v2_5', voices: ['JBFqnCBsd6RMkjVDRZzb'], limit: 1500, listed: true },
  { name: 'Google Gemini', note: 'Natural, with a free tier in many regions.', baseUrl: google, model: 'gemini-3.8-flash-tts', voices: ['Kore', 'Puck', 'Zephyr', 'Enceladus', 'Algieba'], limit: 700 },
  { name: 'Grok', note: 'Fast and expressive. Uses an xAI key.', baseUrl: xai, model: 'grok-tts', voices: ['eve', 'ara', 'rex'], limit: 1500, listed: true },
  { name: 'Groq', note: 'Very fast English voices.', baseUrl: groq, model: 'canopylabs/orpheus-v1-english', voices: ['troy', 'autumn', 'diana', 'hannah', 'austin', 'daniel'], limit: 200 },
  { name: 'Mistral', note: 'Voxtral, in nine languages.', baseUrl: mistral, model: 'voxtral-mini-tts-2603', voices: ['c69964a6-ab8b-4f8a-9465-ec0925096ec8'], limit: 1500 },
  { name: 'MiniMax', note: 'Expressive, in many languages.', baseUrl: minimax, model: 'speech-2.8-turbo', voices: ['English_expressive_narrator', 'English_Graceful_Lady', 'English_Insightful_Speaker', 'English_radiant_girl', 'English_Persuasive_Man'], limit: 1500 },
  { name: 'OpenAI', note: 'OpenAI retires these speech models on 6 January 2027. Pick another service for lasting use.', baseUrl: openai, model: 'gpt-4o-mini-tts',
    voices: ['marin', 'cedar', 'alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'], limit: 1500 },
];
export const ttsPreset = (baseUrl: string, model: string) => model === browserVoice ? ttsPresets[0]
  : ttsPresets.find(preset => preset.baseUrl === baseUrl.replace(/\/+$/, ''));

export function groqVoice(model: string) {
  if (model === 'canopylabs/orpheus-v1-english') return 'troy';
  if (model === 'canopylabs/orpheus-arabic-saudi') return 'fahad';
}
