// Only structural metadata. Never log URLs, selectors, messages, file names or raw exceptions.
export function trace(event: string, fields: {
  task?: string; tab?: number; step?: number; tool?: string; status?: number; count?: number;
  reason?: string; attempt?: number; automatic?: boolean; elapsedMs?: number;
  from?: number; to?: number; date?: number; options?: number;
} = {}) {
  if (fields.reason || (fields.status && fields.status >= 400)) console.warn(`[OpenTabs] ${event}`, fields);
  else console.info(`[OpenTabs] ${event}`, fields);
}
