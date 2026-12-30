import { browser } from 'wxt/browser';
import { z } from '../protocol/schema';
import type { Scope } from './agent-executor';

const viewport = z.strictObject({
  width: z.number().positive(), height: z.number().positive(),
  masks: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).max(300),
});

// Capture only the current document. Return a bounded, masked preview for one approval.
export async function previewScreen(scope: Scope, signal: AbortSignal) {
  async function check() {
    signal.throwIfAborted();
    const tab = await browser.tabs.get(scope.tabId);
    if (tab.incognito || !tab.active || tab.windowId !== scope.windowId || tab.url !== scope.url ||
        tab.status !== 'complete') throw Error('Tab changed');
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
    // Browsers allow about two captures a second.
    await new Promise(resolve => setTimeout(resolve, 550));
    before = await check();
  }
  const bitmap = await createImageBitmap(await (await fetch(data)).blob());
  try {
    const scale = Math.min(1, 1280 / bitmap.width, 1000 / bitmap.height);
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    ctx.scale(canvas.width / before.width, canvas.height / before.height);
    ctx.fillStyle = '#26334b';
    for (const [x, y, w, h] of before.masks) ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: .78 });
    if (blob.size > 1000000 || blob.type !== 'image/jpeg') throw Error('Image too large');
    return `data:image/jpeg;base64,${new Uint8Array(await blob.arrayBuffer()).toBase64()}`;
  } finally {
    bitmap.close();
  }
}
