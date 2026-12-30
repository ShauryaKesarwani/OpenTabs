import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import type { ModelChoice } from '../settings/model-switch';
import { requestAssistant } from './assistant-client';
import { ChevronIcon, EyeIcon, HideIcon, HistoryIcon, ModelIcon, PlusIcon, SettingsIcon } from './icons';

// Right-click on the character. Shift+F10 or the menu key opens it from the keyboard.
export function BlobMenu({ busy, close, pick, changed }: {
  busy: boolean; close: () => void; pick: (item: 'new' | 'history' | 'settings' | 'hide') => void; changed: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [model, setModel] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [models, setModels] = useState<ModelChoice[]>();
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    void requestAssistant({ type: 'provider-info' }).then(reply => { if ('provider' in reply) setModel(reply.provider?.model); });
    const root = menu.current!.getRootNode() as ShadowRoot;
    menu.current!.querySelector('button')?.focus({ preventScroll: true });
    const inside = (event: Event) => { if (!menu.current?.contains(event.target as Node)) close(); };
    const outside = (event: Event) => { if (event.target !== root.host) close(); };
    root.addEventListener('pointerdown', inside);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      root.removeEventListener('pointerdown', inside);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, []);

  async function expand() {
    setExpanded(!expanded);
    if (expanded || models) return;
    setStatus('Loading models…');
    const reply = await browser.runtime.sendMessage({ type: 'models-list' }).catch(() => undefined);
    setModels(reply?.models);
    setStatus(reply?.models ? reply.models.length ? '' : 'No chat models were listed.' : reply?.error ?? 'Could not load models.');
  }
  async function use(id: string) {
    if (id === model) return close();
    setStatus('Changing…');
    const reply = await browser.runtime.sendMessage({ type: 'models-use', model: id }).catch(() => undefined);
    if (!reply?.current) return setStatus(reply?.error ?? 'Could not change the model.');
    changed();
    close();
  }

  const words = filter.toLowerCase().split(/\s+/);
  const shown = models?.filter(item => words.every(word => item.id.toLowerCase().includes(word))).slice(0, 80);
  return <div ref={menu} className="menu" role="menu" aria-label="OpenTabs" onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); return close(); }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const items = [...menu.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input')];
      const at = items.indexOf((menu.current!.getRootNode() as ShadowRoot).activeElement as HTMLElement);
      items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }}>
    <button type="button" role="menuitem" disabled={busy} onClick={() => pick('new')}><PlusIcon />New chat</button>
    <button type="button" role="menuitem" disabled={busy} onClick={() => pick('history')}><HistoryIcon />History</button>
    <button type="button" role="menuitem" aria-expanded={expanded} disabled={busy || !model} onClick={() => void expand()}>
      <ModelIcon /><span className="menu-label">Model<small>{model ?? 'Not set up'}</small></span><ChevronIcon /></button>
    <div className="fold" data-open={expanded}><div>
      {expanded && <div className="models">
        {!!models && models.length > 8 && <input value={filter} aria-label="Find a model" placeholder="Find a model" onChange={event => setFilter(event.target.value)} />}
        {status && <p role="status" className="quiet">{status}</p>}
        {!!shown?.length && <div className="model-list">{shown.map(item => <button type="button" role="menuitemradio" aria-checked={item.id === model} key={item.id}
          title={item.sees ? `${item.id} (can see pictures)` : item.id} onClick={() => void use(item.id)}><span>{item.id}</span>{item.sees && <EyeIcon />}</button>)}</div>}
      </div>}
    </div></div>
    <button type="button" role="menuitem" onClick={() => pick('settings')}><SettingsIcon />Settings</button>
    <button type="button" role="menuitem" onClick={() => pick('hide')}><HideIcon />Hide</button>
  </div>;
}
