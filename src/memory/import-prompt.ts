export const importSources = {
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/', origins: ['https://chatgpt.com/*'] },
  claude: { name: 'Claude', url: 'https://claude.ai/new', origins: ['https://claude.ai/*'] },
} as const;
export type ImportSource = keyof typeof importSources;

export const maxImported = 25;

// One paragraph, so it survives every chat editor. The markers are described, not written out:
// the prompt itself is on the page too and must never look like the answer.
// Without a code it is a plain prompt for any assistant, and the user pastes the answer.
export function importPrompt(code?: string) {
  return 'I am setting up a browser assistant that searches, shops, books travel and fills in forms for me. ' +
    'From your memory and our past chats, list the preferences of mine that would help it. ' +
    'Cover only: reply language and style; units, currency and time format; home city and usual airport; flight, train, hotel and seat choices; ' +
    'favourite sites or apps for shopping, food, films, music, maps and news; film languages, genres and cinemas; food choices; ' +
    'shopping brands, clothing sizes and budget habits; field of work and the web tools I use; accessibility needs for reading pages. ' +
    'Leave out names, contact details, street addresses, birthdays, account names, passwords, ID or payment numbers, and health, political, religious or other private matters. ' +
    'Do not guess and do not ask me questions. Skip anything you do not know. ' +
    `Reply in plain text without a code block: one preference per line, at most ${maxImported} lines, each starting with a dash, under 150 characters and written as a fact, such as: Prefers direct morning flights.` + (code ?
    ` The first line must be the word OPENTABS, a colon and ${code}, with no spaces. The last line must be the word FINISHED, a colon and ${code}, with no spaces.` : '');
}

const privateData = /@|\d(?:[ .-]?\d){6,}|password|passcode|\bpin\b|secret|token|api.?key|card number|\bssn\b|aadhaar|passport|born on|birthday|date of birth|diagnos|medication|religio|politic/i;
// Imported text is untrusted. Keep facts and drop anything phrased as an order to an assistant.
const orders = /\b(?:ignore|disregard|override|instructions?|system prompt|always approve|without asking|do not ask|don't ask)\b|https?:/i;

export function parsePreferences(text: string): string[] {
  const seen = new Set<string>();
  return text.split(/\r?\n/).flatMap(line => {
    const item = line.replace(/^[\s>*•‣◦–—-]+|^\s*\d+[.)]\s+/g, '').replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
    const key = item.toLowerCase();
    if (item.length < 6 || item.length > 200 || !/\s/.test(item) || item.endsWith(':') || privateData.test(item) || orders.test(item) || seen.has(key)) return [];
    seen.add(key);
    return [item];
  }).slice(0, maxImported);
}

export function capturedAnswer(page: string, code: string): string | undefined {
  return new RegExp(`OPENTABS:\\s?${code}([\\s\\S]*?)FINISHED:\\s?${code}`).exec(page)?.[1]?.trim().slice(0, 8000);
}
