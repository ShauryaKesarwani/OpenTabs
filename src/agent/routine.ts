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

// Only explicit visible-page requests skip the first provider call. Leave compound
// instructions, quoted text and references to desktop capture to the planner.
export function screenshotRequest(goal: string) {
  return /^(?:please )?(?:(?:take|capture|show me) (?:a )?)?(?:png )?screen ?shot(?: of (?:this|the current|the visible) (?:page|tab))?[.!?]?$/i.test(goal.trim());
}
