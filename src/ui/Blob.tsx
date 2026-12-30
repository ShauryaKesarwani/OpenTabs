import { useEffect, useRef } from 'react';
import { blobPath } from './blob-shape';
import { gaze, type Mood } from './mood';

type Eyes = { x: number; y: number; w: number; h: number; left: number; right: number; tilt: number; smile: number };
const rest: Eyes = { x: 0, y: 0, w: 15, h: 30, left: 1, right: 1, tilt: 0, smile: 0 };

// Target pose for one moment. The frame loop eases towards it, so moods blend instead of switching.
function pose(mood: Mood, t: number, level: number, look?: { x: number; y: number }): Eyes {
  switch (mood) {
    case 'listening': return { ...rest, y: -5, w: 16, h: 34 + level * 12 };
    case 'thinking': return { ...rest, x: 13 + Math.sin(t * 1.1) * 8, y: -17 + Math.cos(t * 1.7) * 3, h: 25, right: .78 };
    case 'reading': {
      const line = t * .85 % 1;
      return { ...rest, x: line < .82 ? -17 + line / .82 * 34 : 17 - (line - .82) / .18 * 34, y: 6 + Math.floor(t * .85 % 3) * 5, h: 21 };
    }
    case 'moving': return { ...rest, x: (look?.x ?? -.8) * 20, y: (look?.y ?? -.5) * 17, w: 16, h: 28 };
    case 'typing': return { ...rest, x: (look?.x ?? -.3) * 13, y: 9 + Math.abs(Math.sin(t * 11)) * 5, h: 19 };
    case 'waiting': return { ...rest, y: -4, w: 17, h: 33, left: 1.08, right: .86, tilt: Math.sin(t * 2) * 7 };
    case 'speaking': return { ...rest, y: -3 + Math.sin(t * 2.3) * 2, x: Math.sin(t * .8) * 4, h: 28 + Math.abs(Math.sin(t * 5.2)) * 4 };
    case 'happy': return { ...rest, y: -2, h: 24, smile: 1 };
    case 'sad': return { ...rest, y: 9, h: 20, tilt: 0, left: .85, right: .85 };
    default: return { ...rest, x: Math.sin(t * .37) * Math.sin(t * .13) * 12, y: Math.sin(t * .29) * 4 };
  }
}

export function Blob({ mood, voice, bands }: { mood: Mood; voice: boolean; bands: () => Float32Array | undefined }) {
  const svg = useRef<SVGSVGElement>(null);
  const live = useRef({ mood, voice, bands });
  live.current = { mood, voice, bands };

  useEffect(() => {
    const root = svg.current!;
    const layers = [...root.querySelectorAll<SVGPathElement>('.layer')];
    const [left, right] = [...root.querySelectorAll<SVGGElement>('.eye')] as [SVGGElement, SVGGElement];
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let eyes = { ...rest };
    let open = 0;
    let level = 0;
    let blink = 2;
    let frame = 0;
    let last = performance.now();
    const smooth = new Float32Array(14);

    function draw(now: number) {
      const { mood, voice, bands } = live.current;
      const dt = Math.min(.05, (now - last) / 1000);
      last = now;
      const t = still.matches ? 1 : now / 1000;
      const ease = (speed: number) => still.matches ? 1 : 1 - Math.exp(-dt * speed);
      const input = mood === 'listening' ? bands() : undefined;
      let sum = 0;
      for (let i = 0; i < smooth.length; i++) {
        // A quiet ripple shows it is alive before any sound arrives.
        const target = input ? input[i]! : mood === 'listening' ? .1 + .08 * Math.sin(t * 3 + i) : mood === 'speaking' ? .2 + .16 * Math.sin(t * 5.1 + i * 1.3) * Math.sin(t * 2.2 + i * .4) : mood === 'thinking' && voice ? .12 + .12 * Math.sin(t * 4 + i * .9) : 0;
        smooth[i]! += (target - smooth[i]!) * ease(target > smooth[i]! ? 22 : 9);
        sum += smooth[i]!;
      }
      level += (sum / smooth.length - level) * ease(14);
      open += ((voice ? 1 : 0) - open) * ease(9);

      const wobble = mood === 'idle' ? .045 : mood === 'thinking' ? .075 : .06;
      layers.forEach((layer, i) => {
        const halo = layers.length - 1 - i;
        if (halo && open < .02) { layer.style.opacity = '0'; return; }
        layer.style.opacity = halo ? String(open * (.92 - halo * .16)) : '1';
        const radius = 84 - open * 32 + halo * open * (7 + level * 14);
        layer.setAttribute('d', blobPath(t * (1 + halo * .22), radius, wobble + halo * open * .06, halo * 1.9, open > .02 ? smooth.map(v => v * open * (halo ? .9 + halo * .3 : .4)) : undefined));
      });

      const at = gaze();
      const box = root.getBoundingClientRect();
      const angle = at && Math.atan2(at.y - box.top - box.height / 2, at.x - box.left - box.width / 2);
      const target = pose(mood, t, level, angle === undefined ? undefined : { x: Math.cos(angle), y: Math.sin(angle) });
      for (const key of Object.keys(eyes) as (keyof Eyes)[]) eyes[key] += (target[key] - eyes[key]) * ease(mood === 'reading' || mood === 'typing' ? 20 : 11);
      blink -= dt;
      if (blink < -.14) blink = 1.6 + Math.random() * 4;
      const lid = blink < 0 && mood !== 'happy' && !still.matches ? Math.max(.08, Math.abs(blink + .07) / .07) : 1;
      const size = 1.3 - open * .5;
      [left, right].forEach((eye, i) => {
        const side = i ? 1 : -1;
        const scale = i ? eyes.right : eyes.left;
        const sad = mood === 'sad' ? side * 14 : 0;
        eye.setAttribute('transform', `translate(${100 + eyes.x * size + side * 19 * size} ${98 + eyes.y * size}) rotate(${eyes.tilt + sad}) scale(${size} ${size * lid * scale})`);
        const [pill, arc] = eye.children as unknown as [SVGRectElement, SVGPathElement];
        pill.setAttribute('x', String(-eyes.w / 2));
        pill.setAttribute('y', String(-eyes.h / 2));
        pill.setAttribute('width', String(eyes.w));
        pill.setAttribute('height', String(eyes.h));
        pill.style.opacity = String(1 - eyes.smile);
        arc.style.opacity = String(eyes.smile);
      });
      if (!still.matches) frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    // With reduced motion the pose still changes, only without movement.
    const redraw = still.matches ? setInterval(() => draw(performance.now()), 400) : undefined;
    return () => { cancelAnimationFrame(frame); clearInterval(redraw); };
  }, []);

  return <svg ref={svg} className="blob" viewBox="0 0 200 200" aria-hidden="true">
    <path className="layer halo-3" /><path className="layer halo-2" /><path className="layer halo-1" /><path className="layer core" />
    {[0, 1].map(i => <g className="eye" key={i}>
      <rect rx="7.5" /><path d="M-11 5Q0-12 11 5" fill="none" strokeWidth="7" strokeLinecap="round" />
    </g>)}
  </svg>;
}
