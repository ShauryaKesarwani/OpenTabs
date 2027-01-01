import { z } from '../protocol/schema.ts';

export const defaultPersonality = 'Lead with the result in one or two plain sentences. Use a short list for several options. Keep spoken answers easy to follow.';
export const personalityLimit = 600;
export const reviewIntervals = [2, 4, 6, 8, 10] as const;

// Lists contain canonical hostnames only. URLs, credentials, wildcards, ports and paths
// are never persisted. Explicit IP addresses match only themselves.
export function hostname(input: string): string {
  const name = input.trim().replace(/\.$/, '');
  if (!name || /[\s/?#@%\\]/u.test(name) || (name.includes(':') && !/^\[[\da-f:]+\]$/i.test(name))) return '';
  try {
    const host = new URL('https://' + name).hostname;
    if (host.startsWith('[')) return host;
    if (host.length > 253 || !host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return '';
    return host;
  } catch { return ''; }
}

export function webHost(url: string) {
  try {
    const site = new URL(url);
    return /^https?:$/.test(site.protocol) && !site.username && !site.password ? hostname(site.hostname) : '';
  } catch { return ''; }
}

const hosts = z.array(z.string().max(255).transform(hostname).pipe(z.string().min(1))).max(100)
  .transform(items => [...new Set(items)]);
export const learningSettings = z.strictObject({
  paused: z.boolean(), preferences: z.boolean(), facts: z.boolean(), navigation: z.boolean(), journal: z.boolean(),
  interval: z.union(reviewIntervals.map(n => z.literal(n))), allow: hosts, block: hosts,
  personality: z.string().trim().max(personalityLimit),
});
export type LearningSettings = z.infer<typeof learningSettings>;
export type Policy = LearningSettings & { revision: string };
export type Source = { url: string; privateTab: boolean };

export function readPolicy(data: Record<string, unknown>): Policy {
  const parsed = learningSettings.parse({
    paused: data.learningPaused ?? false,
    preferences: data.learningEpoch === undefined || !!(typeof data.learningEpoch === 'string' && data.learningEpoch),
    facts: data.learnFacts === true, navigation: data.learnNavigation === true,
    journal: data.learnJournal === true, interval: data.reviewInterval ?? 4,
    allow: data.learningAllow === undefined ? [] : data.learningAllow,
    block: data.learningBlock === undefined ? [] : data.learningBlock,
    personality: data.personality ?? defaultPersonality,
  });
  return { ...parsed, revision: typeof data.learningRevision === 'string' ? data.learningRevision : 'initial' };
}

function listed(site: string, rules: string[]) {
  return rules.some(rule => site === rule || (!/^[\d.]+$/.test(site) && site.endsWith('.' + rule)));
}

export function permits(policy: Policy, source: Source) {
  if (policy.paused || source.privateTab !== false) return false;
  const site = webHost(source.url);
  return !!site && !listed(site, policy.block) && (!policy.allow.length || listed(site, policy.allow));
}

// Parsed only inside the extension's own learning page, after explicit submission.
export function commandChange(command: string, policy: Policy, current: string) {
  const input = command.trim();
  if (input === 'pause' || input === 'resume') return { paused: input === 'pause' };
  const cadence = /^cadence (2|4|6|8|10)$/.exec(input);
  if (cadence) return { interval: Number(cadence[1]) as Policy['interval'] };
  const block = /^block(?:\s+(\S+))?$/.exec(input);
  if (!block) throw Error('Use block, block example.org, pause, resume or cadence 4.');
  const site = hostname(block[1] ?? current);
  if (!site) throw Error('Specify a hostname, for example block example.org.');
  if (policy.block.includes(site)) throw Error('Already blocked.');
  return { block: [...policy.block, site] };
}
