// A closed smooth outline around (100,100). Bands push it outwards like a waveform bent into a ring.
export function blobPath(time: number, radius: number, wobble: number, seed: number, bands?: ArrayLike<number>) {
  const count = bands ? 28 : 12;
  const points = Array.from({ length: count }, (_, i) => {
    const angle = i / count * Math.PI * 2;
    // Mirror the bands so the ring has no seam.
    const band = bands?.length ? bands[Math.min(bands.length - 1, Math.floor(Math.abs((i / count * 2 + seed * .13) % 2 - 1) * bands.length))]! : 0;
    const drift = Math.sin(angle * 2 + time * .9 + seed) * .5 + Math.sin(angle * 3 - time * 1.3 + seed * 2.1) * .32 + Math.sin(angle * 5 + time * .7 + seed * .7) * .18;
    const r = radius * (1 + drift * wobble) + band * 30 * (.75 + .25 * Math.sin(i * 2.4 + time * 6));
    return [100 + Math.cos(angle) * r, 100 + Math.sin(angle) * r] as const;
  });
  const at = (i: number) => points[(i + count) % count]!;
  let path = `M${at(0).map(n => n.toFixed(1)).join(' ')}`;
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    path += `C${[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]].map(n => n.toFixed(1)).join(' ')}`;
  }
  return path + 'Z';
}
