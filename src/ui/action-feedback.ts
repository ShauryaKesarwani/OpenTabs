import { lookAt } from './mood';

// One cursor glides between actions instead of appearing anew each time.
export function createActionFeedback(layer: () => HTMLElement | undefined) {
  let previous: { x: number; y: number } | undefined;
  let clear = () => {};
  return function show(target: { getBoundingClientRect(): DOMRect }, action: string) {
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
    lookAt(x, y);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const from = previous ?? { x: innerWidth - 41, y: innerHeight - 41 };
      const [dx, dy] = [x - from.x, y - from.y];
      const bend = Math.min(60, Math.hypot(dx, dy) * .12) / (Math.hypot(dx, dy) || 1);
      // A slight arc reads as a hand. The page action follows after 190 ms.
      pointer.animate([0, .2, .45, .7, .88, 1].map(t => {
        const arc = Math.sin(t * Math.PI) * bend;
        return { transform: `translate(${from.x + dx * t - dy * arc}px,${from.y + dy * t + dx * arc}px)` };
      }), { duration: 180, easing: 'cubic-bezier(.3,.1,.2,1)' });
      pointer.animate([{ scale: 1 }, { scale: .8 }, { scale: 1 }], { delay: 180, duration: 220, easing: 'ease-out' });
      ring.animate([{ opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1 }], { delay: 90, duration: 200, easing: 'ease-out', fill: 'backwards' });
    }
    previous = { x, y };
    const listeners = new AbortController();
    const hide = () => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return clear();
      for (const node of [ring, pointer]) node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
      timer = setTimeout(clear, 180);
    };
    let timer = setTimeout(hide, 1100);
    clear = () => {
      listeners.abort();
      clearTimeout(timer);
      ring.remove();
      pointer.remove();
    };
    window.addEventListener('scroll', clear, { capture: true, signal: listeners.signal });
    window.addEventListener('resize', clear, { signal: listeners.signal });
  };
}
