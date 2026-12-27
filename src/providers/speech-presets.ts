export const groq = 'https://api.groq.com/openai/v1';
export const google = 'https://generativelanguage.googleapis.com/v1beta';
export const speechPresets = [
  { name: 'Groq', baseUrl: groq, stt: 'whisper-large-v3-turbo', tts: 'canopylabs/orpheus-v1-english' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', stt: 'gpt-4o-mini-transcribe', tts: 'gpt-4o-mini-tts' },
  { name: 'Google Gemini', baseUrl: google, stt: 'gemini-helium', tts: 'gemini-3.8-flash-tts' },
] as const;

export function groqVoice(model: string) {
  if (model === 'canopylabs/orpheus-v1-english') return 'troy';
  if (model === 'canopylabs/orpheus-arabic-saudi') return 'fahad';
}
