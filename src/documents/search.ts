const generic = new Set('the and for are you your what how who can tell about please with this that have use from document file'.split(' '));

export function keywords(text: string) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter((word) => word.length >= 3 && !generic.has(word)));
}

export function chunks(text: string): string[] {
  const normalized = text.trim().replace(/\s+/gu, ' ');
  const parts: string[] = [];
  for (let start = 0; start < normalized.length;) {
    let end = start + 600;
    if (end < normalized.length) {
      const boundary = normalized.lastIndexOf(' ', end);
      if (boundary > start + 300) end = boundary;
    }
    parts.push(normalized.slice(start, end).trim());
    start = end;
  }
  return parts;
}

export function cite(source: string, index: number, part: string) {
  return `[${source}, chunk ${index + 1}] ${part}`;
}

export function rankExcerpts(terms: Set<string>, name: string, parts: string[]) {
  const source = name.replace(/\s+/gu, ' ').slice(0, 120);
  return parts.map((part, index) => ({
    score: [...keywords(part)].filter((word) => terms.has(word)).length,
    text: cite(source, index, part),
  })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
}
