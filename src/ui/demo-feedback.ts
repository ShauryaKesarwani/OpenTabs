type Point = { x: number; y: number };

export function createDemoFeedback() {
  let cursor: HTMLElement | undefined;
  let position: Point | undefined;
  let animation: Animation | undefined;
  let listeners = new AbortController();
  let timer: number | undefined;
  const highlights: HTMLElement[] = [];

  function clear() {
    listeners.abort();
    listeners = new AbortController();
    window.clearTimeout(timer);
    animation?.cancel();
    cursor?.remove();
    cursor = position = animation = undefined;
    for (const highlight of highlights.splice(0)) highlight.remove();
  }

  async function move(layer: HTMLElement, input: HTMLInputElement, start: Point) {
    if (!input || !layer.isConnected) throw Error('Missing demo target');
    const options = { signal: listeners.signal };
    window.addEventListener('resize', clear, options);
    window.addEventListener('scroll', clear, options);
    input.addEventListener('input', clear, options);
    window.clearTimeout(timer);
    timer = window.setTimeout(clear, 4300);
    const rect = input.getBoundingClientRect();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (!cursor) {
        cursor = document.createElement('div');
        cursor.className = 'demo-cursor';
        layer.append(cursor);
      }
      const from = position ?? start;
      position = { x: rect.right - 20, y: rect.top + 8 };
      animation?.cancel();
      animation = cursor.animate([from, position].map(({ x, y }) => ({
        transform: `translate3d(${x}px, ${y}px, 0)`,
      })), {
        delay: highlights.length ? 230 : 0, duration: highlights.length ? 520 : 720,
        easing: 'cubic-bezier(.42,0,.22,1)', fill: 'both',
      });
      await animation.finished;
    }

    const onTarget = () => {
      const current = input.getBoundingClientRect();
      return !options.signal.aborted && layer.isConnected &&
        current.right === rect.right && current.top === rect.top &&
        current.width === rect.width && current.height === rect.height;
    };

    // A green outline is added only after the value has been read back.
    function highlight() {
      if (options.signal.aborted) return;
      const highlight = document.createElement('div');
      highlight.className = 'demo-highlight';
      Object.assign(highlight.style, {
        left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      });
      highlights.push(highlight);
      layer.append(highlight);
      if (cursor && highlights.length === 2) {
        cursor.animate([{ opacity: 1 }, { opacity: 0 }], { delay: 500, duration: 220, fill: 'forwards' });
      }
    }
    return { onTarget, highlight };
  }

  return { move, clear };
}
