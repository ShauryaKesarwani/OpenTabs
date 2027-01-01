// Charge each HTTP attempt, including corrections and retries. Estimates are independent
// of provider usage reporting. Keep an explicit allowance for a single screenshot.
export class BudgetError extends Error {
  constructor() {
    super('Token budget reached. Check completed actions and start a smaller request.');
  }
}

export function reserveTokens(used: number, body: string, window = 32768, image?: string) {
  const text = image ? body.replace(image, '') : body;
  const input = Math.ceil(new TextEncoder().encode(text).length / 3) + (image ? 4096 : 0);
  const output = Math.min(2048, window - input, 128000 - used - input);
  if (output < 256 || input > 32768) throw new BudgetError();
  return { output, used: used + input + output };
}
