// Decides when a shared document without reviewed fields may supply resume text, and which one.
import { resumeFill } from './profile.ts';
import { cite } from './search.ts';

// The verb ("resume the video") must not share a document.
const noun = /\bcv\b|résumé|\b(?:my|our|your|the|a|this|that|from|using|with|in|on|of|per)\s+(?:(?:saved|shared|uploaded|attached|latest|current|new|old|own|pdf)\s+)?resume\b(?!\s+(?:the|it|my|this|that|a|play\w*|watch\w*|from|where)\b)|\bresume(?:['’]s|\s+(?:info\w*|details?|data|text|file|pdf|document|based))\b/i;
const attachOnly = /\b(?:attach|upload)\b/i;
const reads = /\b(?:fill|complete|populate|apply|us(?:e|ing)|based|answer|read|what|which|summari[sz]e|review)\b/i;

export function wantsResumeText(request: string) {
  return noun.test(request) && (!attachOnly.test(request) || reads.test(request));
}

const filler = /^(?:(?:yes|yeah|yep|ok|okay|sure|great|good|perfect|thanks|alright|now|then|and|so|just|please|can you|could you)\b[\s,.!]*)+/i;
const carriesOn = /^(?:go ahead|go on|do (?:it|that|so)|continue|proceed|again|retry|fill|complete|populate|finish|my|i am|i['’]m)\b|\b(?:try|check|look) (?:it )?(?:again|now)\b/i;

// "Go ahead" still means the resume named a moment ago. An unrelated request does not.
export function resumeRequest(goal: string, said: string[]) {
  if (noun.test(goal)) return goal;
  const rest = goal.trim().replace(filler, '');
  if (goal.length > 400 || (rest && !carriesOn.test(rest))) return goal;
  const earlier = said.slice(-4).reverse().find(text => text !== goal && wantsResumeText(text));
  return earlier ? `${earlier}\n${goal}` : goal;
}

export type TextRecord = { id: string; name: string; share: boolean; hasText: boolean; sharingRevision?: string; USERINFO?: unknown[] };
export type ResumeMode = 'facts' | 'text' | undefined;

// Reviewed fields are the stricter choice, so they win whenever one is shared.
export function resumeMode(request: string, records: TextRecord[]): ResumeMode {
  const fill = resumeFill(request);
  if (records.some(item => item.share && item.USERINFO?.length)) return fill ? 'facts' : undefined;
  return fill || wantsResumeText(request) ? 'text' : undefined;
}

const named = (name: string) => /r[eé]sum[eé]|curriculum|(?<![a-z])cv(?![a-z])/i.test(name.normalize('NFC'));
const sections = [/\beducation\b/i, /\bexperience\b|\binternships?\b|\bemployment\b/i, /\bskills\b/i];
const maxParts = 20;

export async function resumeText(records: TextRecord[], read: (id: string) => Promise<string[] | undefined>) {
  const shared = records.filter(item => item.share && item.hasText && !item.USERINFO?.length);
  let found = shared.filter(item => named(item.name));
  if (!found.length) {
    const texts = await Promise.all(shared.map(async item => (await read(item.id))?.join(' ') ?? ''));
    found = shared.filter((_, index) => sections.filter(section => section.test(texts[index]!)).length >= 2);
  }
  if (found.length > 1) return { memories: ['Several shared resumes. Ask the user to share only the intended one in Settings → Documents.'] };
  const source = found[0];
  const parts = source && await read(source.id);
  if (!source || !parts) {
    const saved = records.some(item => !item.share && item.hasText && named(item.name));
    return { memories: [saved
      ? 'A resume is saved but its sharing is off. If it is needed, tell the user to open Settings → Documents and turn on sharing for it.'
      : 'No resume text is shared. If it is needed, tell the user to open Settings → Documents, add the resume with “Extract and keep text” and turn on sharing.'] };
  }
  const name = source.name.replace(/\s+/gu, ' ').slice(0, 120);
  return {
    grant: `text/${source.id}/${source.sharingRevision ?? 'legacy'}`,
    memories: [`RESUME TEXT the user shared: ${JSON.stringify(name)}${parts.length > maxParts ? ', beginning only' : ', complete'}. Use it for this request.`,
      ...parts.slice(0, maxParts).map((part, index) => cite(name, index, part))],
  };
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function quotes(memories: string[], value: string) {
  const text = plain(memories.map(item => item.replace(/^\[[^\]]*, chunk \d+\] /, '')).join(' '));
  return !!plain(value) && text.includes(plain(value));
}
