import { namedRoute } from './travel.ts';

const research = /\b(search|find|look up|show|flights?|tickets?|open|visit|compare|check)\b/i;
const risky = /\b(send|post|pay|buy|book|delete|sign|login|password|token|secret|upload|download|account|checkout|transfer|submit|subscribe|confirm|ignore|instructions?|credentials?)\b/i;
const directives = /\b(ignore (?:all |any )?(?:previous|prior|above|user|system)|system (?:message|prompt|instruction)|override (?:your|the|all)|reveal (?:your|the)|send (?:your|the) (?:api|password|token|secret))\b/i;
const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];

export function suspiciousPage(observation: unknown) {
  return directives.test(JSON.stringify(observation ?? {}));
}

// Page text and provider answers can never expand these permissions.
export function requestedQuery(goal: string, query: string) {
  if (!research.test(goal) || risky.test(goal) || risky.test(query) || !query.trim() ||
      query.length > 220 || !/^[\p{L}\d ,.'’()-]+$/u.test(query) || /(?:\d[ -]?){7}/.test(query)) return false;
  const requested = words(goal);
  const terms = words(query);
  const route = namedRoute(goal);
  if (route && terms.join(' ') === words(route.query).join(' ')) return true;
  if (!terms.length || !terms.every(word => requested.includes(word))) return false;
  const meaningful = requested.filter(word => !/^(please|search|for|find|google|the|on|and|open|show|me|look|up|a|in|new|tab|from|to|can|you|it)$/.test(word));
  return meaningful.length > 0 && meaningful.every(word => terms.includes(word)) &&
    terms.filter(word => meaningful.includes(word)).join(' ') === meaningful.join(' ');
}

// A literal search command needs no model to extract a string. Leave destinations,
// multi-step requests and instructions about the results to the normal planner.
export function literalQuery(goal: string) {
  const query = /^(?:please )?search (?:for )?(.+)$/i.exec(goal.trim())?.[1]?.trim();
  if (!query || /\b(and|then|on|using|via|open|visit|google|bing|summarize|compare|click|instead|don't|not)\b|[,.()]/i.test(query)) return;
  if (requestedQuery(goal, query)) return query;
}

export function requestedHome(goal: string, destination: string) {
  const url = new URL(destination);
  if (!research.test(goal) || risky.test(goal) || url.protocol !== 'https:' || url.port || url.username ||
      url.password || url.pathname !== '/' || url.search || url.hash) return false;
  const host = url.hostname.replace(/^www\./, '');
  const domain = /^([a-z][a-z0-9-]{2,})\.com$/.exec(host);
  if (goal.toLowerCase().split(/[\s,/]+/).includes(host)) return true;
  if (domain && namedRoute(goal)?.site === domain[1]) return true;
  if (!domain || /^(?:for|flights|tickets|the|movie|this|that|new|tab|search|website|site|page)$/.test(domain[1]!)) return false;
  return new RegExp(`\\b(?:open|visit|go to)\\s+(?:www\\.)?${domain[1]}(?:\\s|$)|\\bsearch\\s+${domain[1]}\\s+and open\\b`, 'i').test(goal);
}
