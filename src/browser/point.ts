import { labelRisk, type Risk } from '../agent/policy.ts';
import { mainPlayer } from './media.ts';
import { inspectTarget, type Target } from './page-context.ts';

// What a position on screen belongs to: a listed control, or a bare surface such as a game canvas.
export type Point = { element: Element; label: string; risk: Risk; x: number; y: number; target?: Target };

// Only page-owned frames can be entered. The browser keeps other sites' frames closed to scripts.
export function innerDocument(frame: Element): Document | undefined {
  try { return (frame as HTMLIFrameElement).contentDocument ?? undefined; } catch { return; }
}

export function pointAt(across: number, down: number): Point | { failed: string } {
  let x = Math.min(innerWidth - 1, across / 1000 * innerWidth), y = Math.min(innerHeight - 1, down / 1000 * innerHeight);
  // The assistant floats above the page and must never be its own target.
  let element = document.elementsFromPoint(x, y).find(e => !e.matches('opentabs-assistant'));
  while (element?.shadowRoot) {
    const inner = element.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === element) break;
    element = inner;
  }
  while (element?.matches('iframe,frame')) {
    const inside = innerDocument(element);
    if (!inside) return { failed: 'That part is an embedded frame of another site. Open its frame address in the tab instead.' };
    const rect = element.getBoundingClientRect();
    x -= rect.left + element.clientLeft;
    y -= rect.top + element.clientTop;
    const next = inside.elementFromPoint(x, y);
    if (!next) break;
    element = next;
  }
  if (!element) return { failed: 'Nothing is there.' };
  const control = element.closest('a,button,input,select,textarea,summary,label,[role=button],[role=link],[contenteditable]');
  if (element.ownerDocument === document) {
    const labelled = control instanceof HTMLLabelElement && control.control && inspectTarget(control.control);
    if (labelled) return { element, label: labelled.label, risk: labelled.risk, x, y, target: labelled };
    for (let node: Element | null = element; node && node !== document.body; node = node.parentElement) {
      const target = inspectTarget(node);
      if (target) return { element, label: target.label, risk: target.risk, x, y, target };
      if (node === control) break;
    }
    if (control || element.closest('[data-private],[data-sensitive]')) return { failed: 'That control is private or unavailable, so it stays with the user.' };
  } else if (control?.matches('input,select,textarea,[contenteditable]')) return { failed: 'Fields inside a frame cannot be used.' };
  const text = ((control ?? element) as HTMLElement).innerText?.replace(/\s+/g, ' ').trim() ?? '';
  // Large areas hold unrelated words. A short one describes what the click means.
  // Players put empty layers over the picture. A click there still means the video.
  const video = !text && !control && element.ownerDocument === document ? mainPlayer() : undefined;
  const label = element.matches('canvas') ? 'canvas' : video && document.elementsFromPoint(x, y).includes(video) ? 'Video player' : text && text.length <= 80 ? text : 'page area';
  return { element, label, risk: labelRisk(label), x, y };
}

const fields = 'input,select,textarea,[contenteditable],[data-private],[data-sensitive],[role=textbox]';

// Hidden in every picture of the page: form fields, video and frames of other sites.
// Drawings and the page's own frames stay visible, because a game or a map is what the picture is for.
export function sensitiveAreas(root: Document | ShadowRoot = document, left = 0, top = 0): DOMRect[] {
  const areas = [...root.querySelectorAll(`${fields},video`)].map(node => node.getBoundingClientRect());
  for (const host of root.querySelectorAll('*')) {
    if (host.shadowRoot) areas.push(...sensitiveAreas(host.shadowRoot));
  }
  for (const frame of root.querySelectorAll('iframe,frame')) {
    const rect = frame.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const inside = innerDocument(frame);
    if (inside) areas.push(...sensitiveAreas(inside, rect.left + frame.clientLeft, rect.top + frame.clientTop));
    else areas.push(rect);
  }
  return areas.map(r => new DOMRect(r.x + left, r.y + top, r.width, r.height));
}
