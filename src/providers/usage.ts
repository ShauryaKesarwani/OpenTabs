export type ContextUsage = { used: number; estimated: boolean };

export function contextUsage(usage: unknown, payload: string, output: string, image = false): ContextUsage {
  if (usage && typeof usage === 'object') {
    const total = 'total_tokens' in usage ? usage.total_tokens : undefined;
    if (typeof total === 'number' && Number.isSafeInteger(total) && total > 0) return { used: total, estimated: false };
    if ('prompt_tokens' in usage && typeof usage.prompt_tokens === 'number' &&
        Number.isSafeInteger(usage.prompt_tokens) && usage.prompt_tokens > 0) {
      return { used: usage.prompt_tokens + Math.ceil(output.length / 4), estimated: true };
    }
  }
  return { used: Math.ceil((payload.length + output.length) / 4) + (image ? 4096 : 0), estimated: true };
}
