import { browser } from 'wxt/browser';
import { z } from '../protocol/schema';
import { canShareContext, hasAccess } from '../settings/browser-context';
import type { Scope } from './agent-executor';
import { ping } from './page-channel';

const viewport = z.strictObject({
  width: z.number().positive(), height: z.number().positive(),
  masks: z.array(z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()])).max(300),
});

// The active tab is a moving target. Check the actual top document as well as the tab URL.
export async function currentScreen(scope: Scope) {
  const [granted, sharing, tab, here] = await Promise.all([
    hasAccess('screen'), canShareContext(), browser.tabs.get(scope.tabId), ping(scope.tabId),
  ]);
  return granted && sharing && !tab.incognito && tab.active && tab.windowId === scope.windowId &&
    tab.url === scope.url && tab.status === 'complete' && !!here && here !== 'busy' &&
    here.documentKey === scope.documentKey && here.url === scope.url;
}

// Capture only the reviewed document. Return a bounded, masked preview for one send.
export async function previewScreen(scope: Scope, signal: AbortSignal) {
  async function check() {
    signal.throwIfAborted();
    if (!await currentScreen(scope)) throw Error('Tab changed');
    return viewport.parse(await browser.tabs.sendMessage(scope.tabId, {
      type: 'agent-page', documentKey: scope.documentKey, url: scope.url, action: { tool: 'screen-masks' },
    }, { frameId: 0 }));
  }
  let before = await check();
  let data = '';
  // Masks must match on both sides of the capture. The panel or page may still be moving at first.
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    data = await browser.tabs.captureVisibleTab(scope.windowId, { format: 'png' });
    const after = await check();
    if (JSON.stringify(before) === JSON.stringify(after)) break;
    if (attempt === 3) throw Error('Viewport changed');
    await new Promise(resolve => setTimeout(resolve, 550));
    before = await check();
  }
  const bitmap = await createImageBitmap(await (await fetch(data)).blob());
  try {
    // Keep the original byte limit even for high-entropy PNGs. Reapply masks at each size.
    let scale = Math.min(1, 1280 / bitmap.width, 1000 / bitmap.height);
    for (let attempt = 0; attempt < 4; attempt++, scale *= .75) {
      signal.throwIfAborted();
      const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const sx = canvas.width / before.width, sy = canvas.height / before.height;
      ctx.fillStyle = '#223039';
      for (const [x, y, w, h] of before.masks) {
        ctx.fillRect(Math.floor(x * sx) - 4, Math.floor(y * sy) - 4, Math.ceil(w * sx) + 9, Math.ceil(h * sy) + 9);
      }
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      if (blob.type === 'image/png' && blob.size <= 1_000_000) {
        return `data:image/png;base64,${new Uint8Array(await blob.arrayBuffer()).toBase64()}`;
      }
    }
    throw Error('Image too large');
  } finally {
    bitmap.close();
  }
}
