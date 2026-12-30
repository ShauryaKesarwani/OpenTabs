export const openCode = 'https://opencode.ai/inference/openai/v1';
export const openAI = 'https://api.openai.com/v1';

export class AccountError extends Error {}

export function outputLimit(baseUrl: string, tokens: number) {
  return baseUrl === openAI ? { max_completion_tokens: tokens } : { max_tokens: tokens };
}

export function accountIssue(baseUrl: string, apiKey: string, status?: number) {
  const name = baseUrl === openCode ? 'OpenCode Console' : baseUrl === openAI ? 'OpenAI' : undefined;
  if (!name) return;
  if (!apiKey.trim()) return `Add an ${name} API key in Settings. Browser sign-in does not grant API access.`;
  if (status === 401) return `${name} rejected the API key. Replace it in Settings.`;
  if (status === 403) return `${name} denied access. Check project and model permissions.`;
}
