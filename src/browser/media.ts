import { until } from './input.ts';

// The player a person would mean by "the video": the largest one on screen, never a small preview.
export function mainPlayer(): HTMLVideoElement | undefined {
  const shown = (video: HTMLVideoElement) => {
    const { left, top, right, bottom } = video.getBoundingClientRect();
    const width = Math.min(right, innerWidth) - Math.max(left, 0), height = Math.min(bottom, innerHeight) - Math.max(top, 0);
    return width >= 200 && height >= 100 && video.checkVisibility({ visibilityProperty: true }) ? width * height : 0;
  };
  return [...document.querySelectorAll('video')].map(video => ({ video, size: shown(video) })).filter(item => item.size)
    .sort((a, b) => b.size - a.size)[0]?.video;
}

// Players fade their controls out while playing. They still work, so they count as visible.
export function fadedControl(element: Element) {
  const video = mainPlayer();
  if (!video || !element.checkVisibility({ visibilityProperty: true })) return false;
  let player = video.parentElement;
  while (player && !player.contains(element)) player = player.parentElement;
  if (!player) return false;
  const outer = player.getBoundingClientRect(), inner = video.getBoundingClientRect(), own = element.getBoundingClientRect();
  return own.width > 0 && own.height > 0 && outer.width <= inner.width * 1.3 && outer.height <= inner.height * 1.3 &&
    own.left < innerWidth && own.right > 0 && own.top < innerHeight && own.bottom > 0;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export const playback = (video: HTMLVideoElement) =>
  video.ended ? 'ended' : video.paused ? 'paused' : video.readyState < 3 ? 'loading' : 'playing';

export function mediaState() {
  const video = mainPlayer();
  if (!video) return;
  return { state: playback(video), at: clock(video.currentTime), ...(Number.isFinite(video.duration) && { length: clock(video.duration) }),
    ...(video.muted && { muted: true }), ...(document.fullscreenElement && { fullscreen: true }),
    // Sound needs a user gesture on the page first, unless the browser already trusts the site.
    ...(video.paused && navigator.userActivation?.hasBeenActive === false && { mayNeedUserClick: true }) };
}

// Report what an action did to the player. YouTube waits for a possible double click before it reacts.
export async function watchPlayback<T extends object>(act: () => T | Promise<T>, stop: () => boolean) {
  const video = mainPlayer();
  const paused = video?.paused;
  const result = await act();
  if (!video) return result;
  await until(() => stop() || !video.isConnected || video.paused !== paused, 700);
  return { ...result, media: playback(video), ...(video.paused !== paused && { playbackChanged: true }) };
}

// The browser's own controls ignore scripted clicks, so a click on such a player is carried out directly.
export async function clickPlayer(video: HTMLVideoElement, click: () => void) {
  const { paused } = video;
  click();
  if (!video.controls || await until(() => video.paused !== paused, 400)) return;
  // Waiting for play() could take as long as the video needs to load.
  if (paused) void video.play().catch(() => {});
  else video.pause();
}
