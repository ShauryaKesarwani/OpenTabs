import type { ChatMessage } from '../protocol/assistant';
import type { Step } from './loop';

export const pageDetails = ['light', 'balanced', 'full'] as const;
export type PageDetail = typeof pageDetails[number];

// Leave room for the prompt, tools and a reply when the model's window is small.
export function fittingDetail(preferred: PageDetail, window?: number, used = 0): PageDetail {
  if (!window) return preferred;
  if (window <= 16_000 || used > window * .75) return 'light';
  return window <= 32_000 && preferred === 'full' ? 'balanced' : preferred;
}

const clip = (text: string, size: number) => text.length > size ? `${text.slice(0, size - 1)}…` : text;

// Keep the current exchange whole. Older turns only need to say what they were about.
export function compactMessages(messages: ChatMessage[], budget = 12_000): ChatMessage[] {
  const kept: ChatMessage[] = [];
  let left = budget;
  for (const [age, message] of messages.toReversed().entries()) {
    const content = age === 0 ? message.content : clip(message.content, age < 4 ? Math.max(400, Math.min(4000, left)) : 300);
    if (age >= 4 && content.length > left) break;
    left -= content.length;
    kept.unshift({ ...message, content });
  }
  return kept;
}

// Three recent results in detail, then outcomes, then one line for the rest.
export function compactSteps(steps: Step[]): string[] {
  const lines = steps.map(({ action, label, result }, index) => {
    const { tool, ...args } = action;
    if ('id' in args && label) args.id = label;
    const age = steps.length - index;
    if (age > 12) return `${tool} ${label ?? ''}`.trim();
    const outcome = clip(JSON.stringify(result) ?? 'done', tool === 'read_pages' && age <= 6 ? 9000 : age <= 3 ? 2500 : 160);
    return `${tool} ${JSON.stringify(args)} → ${outcome}`;
  });
  // Runs of the same old action carry no extra information.
  return lines.reduce<string[]>((all, line) => {
    const last = all.at(-1);
    const [, text, count] = last?.match(/^(.*?)(?: ×(\d+))?$/s) ?? [];
    if (text === line) all[all.length - 1] = `${line} ×${Number(count ?? 1) + 1}`;
    else all.push(line);
    return all;
  }, []);
}

type Element = { id: string; role: string; label: string; options?: { index: number; label: string }[] } & Record<string, unknown>;

// One line per control costs about half of the same JSON. Every page string stays quoted, so
// page text cannot imitate a new section or control.
export function formatPage(observation: unknown): string {
  const { origin, currentPage } = (observation ?? {}) as { origin?: string; currentPage?: Record<string, unknown> };
  if (!currentPage) return '';
  const { title, path, text, elements, uploads, layout, ...rest } = currentPage as Record<string, unknown> & { elements?: Element[]; layout?: Record<string, unknown>[] };
  const state = Object.entries(rest).map(([key, value]) => value === true ? key : `${key}=${JSON.stringify(value)}`);
  const lines = [`page ${JSON.stringify(`${origin ?? ''}${path ?? ''}`)} title ${JSON.stringify(title ?? '')}`];
  if (state.length) lines.push(`state ${state.join(' ')}`);
  if (text) lines.push(`text ${JSON.stringify(text)}`);
  if (uploads) lines.push(`uploads ${JSON.stringify(uploads)}`);
  if (layout?.length) lines.push('layout', ...layout.map(({ kind, label, ...extra }) =>
    [kind, JSON.stringify(label), ...Object.entries(extra).map(([key, value]) => `${key}=${JSON.stringify(value)}`)].join(' ')));
  if (elements?.length) lines.push('controls', ...elements.map(({ id, role, label, options, ...extra }) => {
    const details = Object.entries(extra).flatMap(([key, value]) =>
      value === false ? key === 'checked' ? ['unchecked'] : [] : value === true ? [key] : [`${key}=${JSON.stringify(value)}`]);
    if (options) details.push(`options=${options.map(o => `${o.index}:${JSON.stringify(o.label)}`).join(',')}`);
    return [id, role, JSON.stringify(label), ...details].join(' ');
  }));
  return lines.join('\n');
}
