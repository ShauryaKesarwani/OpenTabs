type Point = { x: number; y: number };

export function createDemoFeedback() {
  let clear = () => {};

  function show(layer: HTMLElement, inputs: HTMLInputElement[], start: Point) {
    clear();
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targets = inputs.map((input) => input.getBoundingClientRect());
    const highlights = targets.map((rect, index) => {
      const highlight = document.createElement('div');
      highlight.className = 'demo-highlight';
      highlight.style.left = `${rect.left}px`;
      highlight.style.top = `${rect.top}px`;
      highlight.style.width = `${rect.width}px`;
      highlight.style.height = `${rect.height}px`;
      layer.append(highlight);
      if (!reducedMotion) {
        highlight.animate([{ opacity: 0 }, { opacity: 1 }], {
          delay: 420 + index * 480, duration: 140, fill: 'backwards',
        });
      }
      return highlight;
    });

    const cursor = document.createElement('div');
    cursor.className = 'demo-cursor';
    if (!reducedMotion) {
      const points = [start, ...targets.map((rect) => ({ x: rect.right - 20, y: rect.top + 8 }))];
      layer.append(cursor);
      cursor.animate(points.map(({ x, y }) => ({ transform: `translate(${x}px, ${y}px)` })), {
        duration: 900, easing: 'ease-in-out', fill: 'forwards',
      });
      cursor.animate([{ opacity: 1 }, { opacity: 0 }], {
        delay: 1400, duration: 220, fill: 'forwards',
      });
    }

    const listeners = new AbortController();
    clear = () => {
      listeners.abort();
      window.clearTimeout(timer);
      cursor.remove();
      for (const highlight of highlights) highlight.remove();
      clear = () => {};
    };
    const timer = window.setTimeout(clear, 4300);
    const options = { signal: listeners.signal };
    window.addEventListener('resize', clear, options);
    window.addEventListener('scroll', clear, options);
    for (const input of inputs) input.addEventListener('input', clear, options);
  }

  return { show, clear: () => clear() };
}
