// Say words, not notation.
export function spokenText(text: string) {
  return text.replace(/```[\s\S]*?```/g, ' ').replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, '').replace(/[*_`#>|]+/g, '').replace(/([^.!?:;,\n])\n+/g, '$1. ').replace(/\s+/g, ' ').trim();
}

// Whole sentences where possible, so the first one plays while the next is prepared.
export function sentences(text: string, limit: number) {
  const parts: string[] = [];
  for (const sentence of text.match(/[^.!?।]+(?:[.!?।]+["')\]]*\s*|$)/g) ?? []) {
    let rest = sentence.trim();
    while (rest.length > limit) {
      const cut = Math.max(rest.lastIndexOf(', ', limit - 1) + 1, 0) || rest.lastIndexOf(' ', limit) || limit;
      parts.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    const last = parts.at(-1);
    // Very short sentences sound choppy on their own.
    if (last && last.length + rest.length < Math.min(limit, 160)) parts[parts.length - 1] = `${last} ${rest}`;
    else if (rest) parts.push(rest);
  }
  return parts;
}
