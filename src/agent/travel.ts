import type { Action } from './tools';
import type { Context, Decision } from './loop';

const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];

// Keep a named travel site and route in the same order for search and form filling.
export function namedRoute(goal: string) {
  const match = /^(?:please )?(?:find|search(?: for)?|show) flights (?:in|on|using) ([a-z][a-z0-9-]{2,30}) (?:for|from) ([\p{L} -]{2,35}) to ([\p{L} -]{2,35})[.!?]?$/iu.exec(goal.trim());
  if (!match || /\b(and|or|not|via|then|for me|today|tomorrow|return|next|from the|book|buy|instead|without)\b/i.test(goal)) return;
  const [, site, origin, destination] = match;
  const city = (s: string) => /^mum$/i.test(s) && /\bkolkata\b/i.test(goal) ? 'Mumbai' : s.trim();
  const from = city(origin!);
  const to = city(destination!);
  if (/\b(from|to|on|in|with|for|at)\b/i.test(`${from} ${to}`) || from.toLowerCase() === to.toLowerCase()) return;
  return { site: site!.toLowerCase(), from, to, query: `${site} flights ${from} to ${to}` };
}
type Control = { id: string; label: string; role: string; option?: boolean; format?: string; combo?: boolean };

export function travelField(label: string) {
  if (/^(?:where )?from\b|^(?:origin|departure airport|departing from)\b/i.test(label)) return 'from';
  if (/^(?:where )?to\b|^(?:destination|arrival airport|flying to)\b/i.test(label)) return 'to';
  if (/^(?:depart|departure|outbound)(?: date)?\b/i.test(label)) return 'date';
}

function dateOf(text: string, now: Date, requireYear = false) {
  const match = /\b(?:(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)|((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\s+(\d{1,2})(?:st|nd|rd|th)?)(?:,?\s+(20\d\d))?\b/ig;
  for (const [, d, m, m2, d2, y] of text.matchAll(match)) {
    const month = months.indexOf((m ?? m2)!.slice(0, 3).toLowerCase());
    if (month < 0 || (requireYear && !y)) continue;
    const day = Number(d ?? d2);
    const year = Number(y ?? now.getFullYear() + Number(month < now.getMonth() ||
      (month === now.getMonth() && day < now.getDate())));
    const date = new Date(Date.UTC(year, month, day));
    if (date.getUTCMonth() === month) return date.toISOString().slice(0, 10);
  }
}

function itinerary(goal: string, now: Date) {
  if (!/\bflights?\b/i.test(goal) || /\b(not|instead|avoid|except|via|or|return|round trip|book|pay|buy|cancel|delete|ignore|don't)\b/i.test(goal)) return;
  const named = namedRoute(goal);
  if (named) return { from: named.from, to: named.to, date: undefined };
  const route = /\bfrom ([\p{L} -]{2,40}?) to ([\p{L} -]{2,40}?)(?= (?:on|for|in|at|departing|leaving|with|\d)\b|[,.!?]|$)/iu.exec(goal);
  if (!route || (goal.match(/\bfrom\b/gi)?.length ?? 0) !== 1 ||
      /\b(and|then|to|for|on|via|from)\b/i.test(`${route[1]} ${route[2]}`) ||
      route[1]!.trim().toLowerCase() === route[2]!.trim().toLowerCase()) return;
  return { from: route[1]!.trim(), to: route[2]!.trim(), date: dateOf(goal, now) };
}

function matchesCity(label: string, city: string) {
  const normalized = label.trim().toLowerCase();
  const name = city.toLowerCase();
  if (normalized !== name && ![' ', ',', ' ('].some(separator => normalized.startsWith(name + separator))) return false;
  if (name === 'mumbai' && /\([a-z]{3}\)/i.test(label) && !/\(BOM\)/i.test(label)) return false;
  if (name === 'kolkata' && /\([a-z]{3}\)/i.test(label) && !/\(CCU\)/i.test(label)) return false;
  return !/\b(select all|nearby|other|pay|book|delete|send|confirm|submit)\b/i.test(label);
}

export function requestedTravelControl(goal: string, action: Action, target: { label: string; option?: boolean; format?: string }, now = new Date()) {
  const trip = itinerary(goal, now);
  if (!trip) return false;
  const field = travelField(target.label);
  if (action.tool === 'type' && field) return action.text === trip[field] &&
    (field !== 'date' || target.format === 'YYYY-MM-DD');
  if (action.tool !== 'click') return false;
  if (target.option) return matchesCity(target.label, trip.from) || matchesCity(target.label, trip.to);
  return !!(field && trip[field]) || !!trip.date && dateOf(target.label, now, true) === trip.date;
}

export function travelControls(observation: unknown) {
  const page = (observation as { currentPage?: { elements?: Control[] } } | undefined)?.currentPage;
  return page?.elements ?? [];
}

export function travelPage(context: Context, goal: string, url: string) {
  if (!/\bflights?\b/i.test(goal)) return false;
  const named = namedRoute(goal)?.site ?? /\b(?:open|visit|go to)\s+(?:www\.)?([\w-]+)/i.exec(goal)?.[1]?.toLowerCase();
  if (named && !new URL(url).hostname.split('.').includes(named)) return false;
  const fields = travelControls(context.observation).map(c => travelField(c.label));
  return (fields.includes('from') && fields.includes('to')) || context.steps.some(s => s.travel);
}

// Keep only step metadata, never input values read from the page.
export function travelStep(context: Context, goal: string, now = new Date()): Decision | undefined {
  const trip = itinerary(goal, now);
  if (!trip) return;
  const controls = travelControls(context.observation);
  const steps = context.steps;
  const last = steps.at(-1);
  const id = `route_${steps.length}`;
  const unique = (matches: Control[]) => matches.length === 1 ? matches[0] : undefined;
  if (last?.action.tool === 'type' && last.result && typeof last.result === 'object' &&
      'verified' in last.result && last.result.verified) {
    const city = last.action.text;
    if (city === trip.from || city === trip.to) {
      const option = unique(controls.filter(c => c.option && matchesCity(c.label, city)));
      if (option) return { id, action: { tool: 'click', id: option.id } };
      if (controls.some(c => c.option) || ('combo' in last.result && last.result.combo)) return;
    }
  }
  if (controls.some(c => c.option)) return;
  for (const field of ['from', 'to', 'date'] as const) {
    const text = trip[field];
    if (!text || steps.some(s => s.action.tool === 'type' && s.action.text === text &&
        s.result && typeof s.result === 'object' && 'verified' in s.result && s.result.verified)) continue;
    const candidates = controls.filter(c => travelField(c.label) === field);
    const input = unique(candidates.filter(c => c.role === 'textbox'));
    if (input && (field !== 'date' || input.format === 'YYYY-MM-DD')) {
      return { id, action: { tool: 'type', id: input.id, text } };
    }
    if (field === 'date') {
      const day = unique(controls.filter(c => c.role === 'button' && dateOf(c.label, now, true) === text));
      if (day && !steps.some(s => s.id.startsWith('day_'))) {
        return { id: `day_${steps.length}`, action: { tool: 'click', id: day.id } };
      }
    }
    const button = unique(candidates.filter(c => c.role === 'button'));
    if (button && !steps.some(s => s.id.startsWith(`open_${field}_`) || s.id.startsWith('day_'))) {
      return { id: `open_${field}_${steps.length}`, action: { tool: 'click', id: button.id } };
    }
    return;
  }
}
