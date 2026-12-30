// What may run without asking. Pages and models supply labels and URLs, never permission:
// anything that commits, pays, sends or deletes needs the user, whatever the page says.
export type Risk = 'none' | 'book' | 'commit';

const commits = 'pay|purchase|check ?out|place (?:bid|order)|complete (?:order|booking|purchase)|order now|send|post|publish|reply|' +
  'delete|remove|erase|reset|confirm|approve|accept|agree|subscribe|unsubscribe|save|download|upload|install|transfer|share|' +
  'submit|authorize|connect|join|register|sign up|follow|unfollow|like|invite|allow|grant|donate|withdraw|deactivate|block|report|' +
  'apply now|cancel (?:booking|order|subscription|account|reservation)';
const linkCommits = 'pay|purchase|check ?out|delete|remove|confirm|unsubscribe|subscribe|download|accept|approve|authorize|register|sign up';
const startsCommit = new RegExp(`^(?:i |yes,? |and )?(?:${commits})\\b`, 'i');
const hasCommit = new RegExp(`\\b(?:${commits}|proceed to pay(?:ment)?)\\b`, 'i');
const startsLinkCommit = new RegExp(`^(?:${linkCommits})\\b`, 'i');
const books = /^(?:book|reserve|buy|order|get tickets?|add to (?:cart|bag|basket))\b|\b(?:book|buy|reserve) (?:now|tickets?|seats?)\b/i;
const price = /(?:₹|\$|€|£|\brs\.?|\binr|\busd)\s?\d/i;
const safeSubmit = /^(?:(?:\w+ )?search|find(?: \w+)?|show(?: \w+)?|filter|apply(?: filters?)?|next|continue|go|done|ok|update results)$/i;
const wantsBooking = /\b(?:book|buy|reserve|order|tickets?|cart|purchase)\b/i;

export function labelRisk(label: string, { link = false, submits = false } = {}): Risk {
  const text = label.trim();
  const short = text.split(/\s+/).length <= 5;
  if (link ? short && startsLinkCommit.test(text) : startsCommit.test(text) || (short && hasCommit.test(text))) return 'commit';
  if (short && books.test(text)) return price.test(text) ? 'commit' : 'book';
  return submits && !safeSubmit.test(text) ? 'commit' : 'none';
}

// Entering a booking flow the user asked for is navigation. Paying for it is not.
export function mayActivate(goal: string, risk: Risk, paymentPage = false) {
  return !!goal && (risk === 'none' || (risk === 'book' && !paymentPage && wantsBooking.test(goal)));
}

// Contact details, long numbers and shared memories need a review unless the user wrote them in this chat.
export function privateText(text: string, said: string, memories: string[] = [], preferences: string[] = []) {
  const known = said.toLowerCase();
  const digits = known.replace(/\D/g, '');
  if ((text.match(/[^\s@/?=&]+@[^\s@/?=&]+\.\w+/g) ?? []).some(email => !known.includes(email.toLowerCase()))) return true;
  if ((text.match(/(?<![\p{L}\d])\+?\d(?:[ .-]?\d){6,}/gu) ?? []).some(run => {
    // Dates and catalogue IDs such as ET00439706 look like long numbers but identify nobody.
    if (/^20\d\d[-.]?[01]\d[-.]?[0-3]\d$/.test(run)) return false;
    return !digits.includes(run.replace(/\D/g, ''));
  })) return true;
  const value = text.trim().toLowerCase();
  if (value.length < 4 || known.includes(value)) return false;
  if (memories.some(memory => memory.toLowerCase().includes(value))) return true;
  // Preferences exist to be used, so a city or cabin may be typed. Repeating a whole one to a site needs a review.
  return preferences.some(item => {
    const preference = item.toLowerCase();
    return value.includes(preference) || (words(value).length >= 3 && preference.includes(value));
  });
}

const searchHost = /^(?:www\.)?(?:google\.(?:com|co\.\w\w|\w\w)|bing\.com|duckduckgo\.com)$/;
const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];

function named(said: string, hostname: string) {
  const spoken = words(said);
  return hostname.split('.').slice(0, -1).some(part => part.length > 2 && part !== 'www' &&
    (spoken.includes(part) || spoken.join('').includes(part)));
}

export function mayNavigate(goal: string, said: string, destination: string, current: string, observed: boolean, memories: string[] = [], preferences: string[] = []) {
  if (!goal) return false;
  const url = new URL(destination);
  const local = url.origin === new URL(current).origin;
  if ((url.protocol !== 'https:' && !local) || url.username || url.password) return false;
  if (observed) return true;
  let payload: string;
  // A numeric path on the site already open is an item, not something being sent there.
  const path = local ? url.pathname.replace(/\d/g, '') : url.pathname;
  try { payload = decodeURIComponent(`${path}${url.search}${url.hash}`.replaceAll('+', ' ')); }
  catch { return false; }
  const values = [...url.searchParams.values()];
  if ([payload, ...values].some(value => privateText(value, said, memories, preferences))) return false;
  return (!url.search && !url.hash) || local || searchHost.test(url.hostname) || named(said, url.hostname);
}

export function maySwitch(goal: string, title: string, destination: string) {
  const target = words(`${title} ${new URL(destination).hostname}`);
  return !!goal && words(goal).some(word => word.length > 3 && target.includes(word));
}
