// Extract a small set of low-risk signals locally. Never copy free-form chat
// text, sites, page content, form values or assistant output into learned notes.
const rules = [
  ['Prefer concise replies.', /\b(?:brief|short|concise|shorter|summari[sz]e|tl;dr)\b/i],
  ['Prefer detailed explanations.', /\b(?:in detail|detailed explanations?|step.by.step|more detail)\b/i],
  ['Prefer bullet points.', /\b(?:bullets?|bullet points?)\b/i],
  ['Prefer tables for comparisons.', /\b(?:as a table|in a table|tabular|comparison table)\b/i],
  ['Prefer metric units.', /\b(?:metric units?|kilomet(?:er|re)s?)\b/i],
  ['Prefer morning flights.', /\b(?:early |morning )flights?\b/i],
  ['Prefer direct flights.', /\b(?:direct|nonstop|non-stop) flights?\b/i],
  ['Prefer train travel.', /\b(?:by train|train travel|trains)\b/i],
  ['Prefer opening links in new tabs.', /\b(?:open|opening) links in new tabs\b/i],
  ['Prefer dark mode.', /\bdark (?:mode|theme)\b/i],
] as const;

export function signals(text: string): { note: string; explicit: boolean }[] {
  if (text.length > 300 || /[\n@:/]|password|secret|token|ignore|\b(?:do not|don't|never|avoid|not|no)\b/i.test(text)) return [];
  const explicit = /\b(?:I prefer|I like|I always|I usually|please always)\b/i.test(text);
  return rules.flatMap(([note, pattern]) => pattern.test(text) ? [{ note, explicit }] : []);
}

export function candidates(turns: ReturnType<typeof signals>[], interval = 4) {
  if (turns.length !== interval || interval < 2 || interval > 10) return [];
  const result = rules.flatMap(([note]) => {
    const evidence = turns.flat().filter(item => item.note === note);
    return evidence.length >= 2 || evidence.some(item => item.explicit)
      ? [{ note, count: evidence.length }] : [];
  });
  if (result.some(item => item.note === rules[0][0]) && result.some(item => item.note === rules[1][0])) {
    return result.filter(item => item.note !== rules[0][0] && item.note !== rules[1][0]);
  }
  return result;
}

// Keep only a fixed rule or field name after a correction. No old values or chat text.
export function signalKey(text: string) {
  const field = /^(University|Major|Employer|Industry|Job title):/i.exec(text)?.[1];
  if (field) return 'fact:' + field.toLowerCase();
  const index = rules.findIndex(([note]) => note.toLowerCase() === text.toLowerCase());
  // Stable identifiers, independent of editable wording.
  return ['brief', 'detail', 'bullets', 'tables', 'metric', 'morning', 'direct', 'rail', 'tabs', 'dark'][index];
}
