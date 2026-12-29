export function createActionFeedback(layer: () => HTMLElement | undefined) {
  let previous: { x: number; y: number } | undefined;
  let clear = () => {};
  return function show(target: HTMLElement, action: string) {
    clear();
    const root = layer();
    if (!root?.isConnected) return;
    const rect = target.getBoundingClientRect();
    const ring = document.createElement('div');
    ring.className = 'action-ring';
    Object.assign(ring.style, { left: `${rect.left}px`, top: `${rect.top}px`,
      width: `${rect.width}px`, height: `${rect.height}px` });
    const pointer = document.createElement('div');
    pointer.className = 'demo-cursor action-pointer';
    const tag = document.createElement('span');
    tag.textContent = action;
    const x = Math.max(4, Math.min(innerWidth - 100, rect.left + rect.width * .65));
    const y = Math.max(4, Math.min(innerHeight - 42, rect.top + rect.height / 2));
    const end = `translate(${x}px,${y}px)`;
    pointer.style.transform = end;
    pointer.append(tag);
    root.append(ring, pointer);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const from = previous ?? { x: innerWidth - 62, y: innerHeight - 60 };
      pointer.animate([{ transform: `translate(${from.x}px,${from.y}px)` }, { transform: end }],
        { duration: 125, easing: 'ease-out' });
    }
    previous = { x, y };
    const listeners = new AbortController();
    clear = () => {
      listeners.abort();
      clearTimeout(timer);
      ring.remove();
      pointer.remove();
    };
    const timer = setTimeout(clear, 1150);
    window.addEventListener('scroll', clear, { capture: true, signal: listeners.signal });
    window.addEventListener('resize', clear, { signal: listeners.signal });
  };
}
