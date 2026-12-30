import { modelSupport, type CatalogModel, type Capability } from '../providers/model-catalog';

const features = [
  ['imageInput', 'Vision', 'Image input'],
  ['stt', 'STT', 'Speech to text'],
  ['tts', 'TTS', 'Text to speech'],
] as const;

function status(url: string, model: CatalogModel, key: Capability) {
  const support = modelSupport(url, model, key);
  if (!support) return { icon: '?', label: 'Unknown', color: 'bg-white/10 text-slate-300', source: 'No conclusive metadata' };
  return support.supported
    ? { icon: '✓', label: 'Supported', color: 'bg-emerald-400/15 text-emerald-200', source: support.source }
    : { icon: '×', label: 'Not supported', color: 'bg-rose-400/15 text-rose-200', source: support.source };
}

export function optionLabel(url: string, model: CatalogModel) {
  return features.map(([key, name]) => `${name} ${status(url, model, key).icon}`).join(' · ');
}

export function ModelBadges({ url, model, compact }: { url: string; model: CatalogModel; compact?: boolean }) {
  return <div className="flex flex-wrap gap-1 text-xs" aria-label="Model capabilities">
    {features.map(([key, name, detail]) => {
      const { icon, label, color, source } = status(url, model, key);
      const description = `${detail}: ${label} · ${source}`;
      return <span key={key} className={`rounded-md px-2 py-1 font-medium ${color}`}
        role="img" aria-label={description} title={description}>
        {icon} {name}{!compact && `: ${label}`}
      </span>;
    })}
  </div>;
}
