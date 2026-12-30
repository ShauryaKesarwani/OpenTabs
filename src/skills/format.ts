import { z } from '../protocol/schema.ts';

// A skill is a name, when to use it, optional sites, and instructions. It guides the model and grants
// nothing: approvals, blocked fields and site access work the same with or without it.
export const skill = z.strictObject({
  id: z.uuid(), name: z.string().trim().min(1).max(60), description: z.string().trim().max(300),
  sites: z.array(z.string().max(120)).max(10), instructions: z.string().trim().min(1).max(4000), enabled: z.boolean(),
});
export type Skill = z.infer<typeof skill>;
export type SkillDraft = Omit<Skill, 'id' | 'enabled'>;
export const maxSkills = 40;

export const starters: SkillDraft[] = [
  { name: 'Flights', description: 'Find flights, plane tickets and air fares between two cities', sites: ['google.com/travel/flights'],
    instructions: 'Unless the user names a site, open https://www.google.com/travel/flights?q=Flights%20from%20CITY%20to%20CITY%20on%20YYYY-MM-DD%20one%20way with the real cities and date. ' +
      'Without a return date choose One way. Report the cheapest and the fastest option with airline, times and price.' },
  { name: 'Films in India', description: 'Find movies, showtimes and cinema tickets in an Indian city, also called BookMyShow or BMS', sites: ['bookmyshow.com'],
    instructions: 'Unless the user names a site, open https://in.bookmyshow.com/explore/movies-CITY with the real city in lower case. ' +
      'Ask which cinema or show only when several fit. Stop at payment.' },
];

export function parseSites(text: string) {
  return [...new Set(text.split(/[\s,]+/).map(site => site.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^(?:www|\*)\./, '').replace(/\/+$/, ''))
    .filter(site => /^[\w-]+(?:\.[\w-]+)+(?:\/[^\s?#]*)?$/.test(site)))].slice(0, 10);
}

// Reads the open SKILL.md layout: frontmatter with a name and description, then instructions.
export function parseSkill(text: string): SkillDraft {
  const [, head = '', body = ''] = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text.trim()) ?? [, '', text];
  const field = (key: string) => {
    const [, value = '', more = ''] = new RegExp(`^[ \\t]*${key}:[ \\t]*(.*)((?:\\r?\\n[ \\t]+(?![\\w-]+:).*)*)`, 'mi').exec(head) ?? [];
    return `${/^[>|][+-]?$/.test(value.trim()) ? '' : value} ${more.replace(/^\s*- /gm, ' ')}`.replace(/\s+/g, ' ').trim().replace(/^(["'])(.*)\1$/, '$2');
  };
  const heading = /^#\s+(.+)$/m.exec(body)?.[1];
  return skill.omit({ id: true, enabled: true }).parse({ name: (field('name') || heading || 'Imported skill').slice(0, 60),
    description: field('description').slice(0, 300), sites: parseSites(field('sites').replace(/[[\]"']/g, '')), instructions: body.trim() });
}

export function formatSkill({ name, description, sites, instructions }: SkillDraft) {
  return `---\nname: ${JSON.stringify(name)}\ndescription: ${JSON.stringify(description)}\n` +
    `${sites.length ? `metadata:\n  sites: ${JSON.stringify(sites.join(', '))}\n` : ''}---\n\n${instructions}\n`;
}

const common = new Set('find with from into that this when also used using user page site website open your between called what which'.split(' '));
const stems = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter(word => !common.has(word)).map(word => word.replace(/(?:es|s)$/, '')));

// Use a skill where its site is open, or when the request talks about what it does.
export function relevantSkills(skills: Skill[], goal: string, url?: string) {
  const asked = stems(goal);
  const { hostname = '', pathname = '' } = url && URL.canParse(url) ? new URL(url) : {};
  return skills.filter(item => item.enabled).map(item => {
    const here = item.sites.some(site => {
      const [host, ...path] = site.split('/');
      return (hostname === host || hostname.endsWith(`.${host}`)) && pathname.startsWith(`/${path.join('/')}`);
    });
    const count = (words: Set<string>) => [...words].filter(word => asked.has(word)).length;
    const named = count(stems(`${item.name} ${item.sites.map(site => site.split('/')[0]!.split('.').at(-2)).join(' ')}`));
    return { item, score: Number(here) * 10 + named * 3 + count(stems(item.description)) };
  }).filter(({ score }) => score >= 2).sort((a, b) => b.score - a.score).slice(0, 3).map(({ item }) => item);
}
