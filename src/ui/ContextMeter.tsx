import type { PublicProvider } from '../settings/provider';
import type { ContextUsage } from '../providers/usage';
import { contextWindow } from '../providers/model-catalog';

export function ContextMeter({ provider, usage }: { provider: PublicProvider; usage?: ContextUsage }) {
  const limit = contextWindow(provider.baseUrl, provider.chatMetadata ?? { id: provider.model });
  if (!usage) return null;
  const { used, estimated } = usage;
  return <div className="grid gap-1 text-xs text-(--quiet)" title="Latest model call, including tool context and reply">
    <div className="flex flex-wrap justify-between gap-1">
      <span>{estimated ? 'Est. context' : 'Context'} · {used.toLocaleString()} used</span>
      <span>{limit ? `${Math.max(0, limit - used).toLocaleString()} left` : 'Set limit in Settings'}</span>
    </div>
    {limit && <progress className="h-1.5 w-full accent-(--accent)" aria-label="Context tokens used"
      value={Math.min(used, limit)} max={limit} />}
  </div>;
}
