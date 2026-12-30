import { useEffect, type RefObject } from 'react';
import { browser } from 'wxt/browser';

// Distances of the character's centre from its nearest corner, so it keeps its place in any window size.
type Place = { side: 'left' | 'right'; rise: 'up' | 'down'; x: number; y: number };
const half = 23;
const edge = half + 12;
const home: Place = { side: 'right', rise: 'up', x: half + 18, y: half + 18 };

function read(value: unknown): Place {
  const place = value as Partial<Place> | undefined;
  return place && (place.side === 'left' || place.side === 'right') && (place.rise === 'up' || place.rise === 'down') &&
    Number.isFinite(place.x) && Number.isFinite(place.y) ? place as Place : home;
}

// Drag the character anywhere, or throw it: it glides, slows down and stays where it stops.
export function useDrag(root: RefObject<HTMLElement | null>, handle: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = root.current!, grip = handle.current!;
    let place = home;
    let frame = 0;
    let suppress = false;
    let drag: { id: number; startX: number; startY: number; dx: number; dy: number; moved: boolean; trail: [number, number, number][] } | undefined;
    const clamp = (value: number, size: number) => Math.min(Math.max(value, edge), Math.max(edge, size - edge));
    const centre = () => ({ x: place.side === 'left' ? place.x : innerWidth - place.x, y: place.rise === 'down' ? place.y : innerHeight - place.y });

    function put(x: number, y: number) {
      x = clamp(x, innerWidth);
      y = clamp(y, innerHeight);
      const side = x < innerWidth / 2 ? 'left' : 'right';
      // Panels open upwards unless the character sits near the top.
      const rise = y < innerHeight * .42 ? 'down' : 'up';
      place = { side, rise, x: side === 'left' ? x : innerWidth - x, y: rise === 'down' ? y : innerHeight - y };
      box.dataset.side = side;
      box.dataset.rise = rise;
      const across = place.x - half, down = place.y - half;
      Object.assign(box.style, { left: side === 'left' ? `${across}px` : 'auto', right: side === 'right' ? `${across}px` : 'auto',
        top: rise === 'down' ? `${down}px` : 'auto', bottom: rise === 'up' ? `${down}px` : 'auto' });
      box.style.setProperty('--room', `${innerHeight - place.y - half - 22}px`);
      // A panel wider than the space beside the character slides back into view.
      box.style.setProperty('--pull', `${Math.max(0, across + Math.min(372, innerWidth - 24) + 12 - innerWidth)}px`);
    }
    const save = () => void browser.storage.local.set({ blobPlace: place }).catch(() => {});

    function glide(vx: number, vy: number) {
      let last = performance.now();
      let { x, y } = centre();
      const step = (now: number) => {
        const dt = Math.min(.032, (now - last) / 1000);
        last = now;
        x = clamp(x + vx * dt, innerWidth);
        y = clamp(y + vy * dt, innerHeight);
        const slow = Math.exp(-dt * 4.2);
        vx *= slow;
        vy *= slow;
        put(x, y);
        if (Math.hypot(vx, vy) > 24) frame = requestAnimationFrame(step);
        else save();
      };
      frame = requestAnimationFrame(step);
    }

    const down = (event: PointerEvent) => {
      if (event.button !== 0) return;
      cancelAnimationFrame(frame);
      suppress = false;
      // A quick flick leaves the character before the first move arrives.
      grip.setPointerCapture(event.pointerId);
      const at = centre();
      drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, dx: event.clientX - at.x, dy: event.clientY - at.y, moved: false, trail: [] };
    };
    const move = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
        drag.moved = true;
        box.dataset.dragging = '';
      }
      drag.trail = [...drag.trail.filter(([, , time]) => event.timeStamp - time < 90), [event.clientX, event.clientY, event.timeStamp]];
      put(event.clientX - drag.dx, event.clientY - drag.dy);
    };
    const up = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const { moved, trail } = drag;
      drag = undefined;
      if (!moved) return;
      suppress = true;
      delete box.dataset.dragging;
      const [first, last] = [trail[0], trail.at(-1)];
      const seconds = first && last ? (last[2] - first[2]) / 1000 : 0;
      // Holding still before letting go places it. Letting go while moving throws it.
      if (seconds > .01 && event.timeStamp - last![2] < 60 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const limit = (v: number) => Math.min(3200, Math.max(-3200, v));
        glide(limit((last![0] - first![0]) / seconds), limit((last![1] - first![1]) / seconds));
      } else save();
    };
    // The click that ends a drag must not open the panel.
    const click = (event: MouseEvent) => {
      if (!suppress) return;
      suppress = false;
      event.stopImmediatePropagation();
      event.preventDefault();
    };
    const resize = () => { const { x, y } = centre(); put(x, y); };
    const changed = (changes: Record<string, { newValue?: unknown }>) => {
      if (!changes.blobPlace || drag) return;
      place = read(changes.blobPlace.newValue);
      resize();
    };
    resize();
    void browser.storage.local.get('blobPlace').then(saved => { if (!drag) { place = read(saved.blobPlace); resize(); } }).catch(() => {});
    grip.addEventListener('pointerdown', down);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
    grip.addEventListener('click', click, true);
    window.addEventListener('resize', resize);
    browser.storage.local.onChanged.addListener(changed);
    return () => {
      cancelAnimationFrame(frame);
      grip.removeEventListener('pointerdown', down);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      grip.removeEventListener('click', click, true);
      window.removeEventListener('resize', resize);
      browser.storage.local.onChanged.removeListener(changed);
    };
  }, []);
}
