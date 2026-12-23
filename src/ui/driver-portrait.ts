import type { DriverId } from '../game/drivers';
import { h } from './dom';

let renderer: ((id: DriverId) => string) | null = null;
const cache = new Map<DriverId, string>();
/** Pictures on the page that still have to be drawn, in order. */
const waiting: { id: DriverId; img: HTMLImageElement }[] = [];

/** How to draw a driver as an image URL (without it, e.g. in tests, there are no pictures). */
export function setPortraitRenderer(fn: (id: DriverId) => string): void {
  renderer = fn;
  cache.clear();
}

/**
 * A picture of the driver. Decorative: put the driver's name next to it. Each driver is drawn
 * once, one per frame, so that a page full of them opens without a hitch.
 */
export function driverPortrait(id: DriverId): HTMLElement {
  if (!renderer) return h('span', { class: 'portrait' });
  const img = h('img', { class: 'portrait', alt: '', draggable: 'false' });
  const src = cache.get(id);
  if (src) img.src = src;
  else {
    waiting.push({ id, img });
    if (waiting.length === 1) requestAnimationFrame(drawNext);
  }
  return img;
}

function drawNext(): void {
  // Pages re-render: skip pictures that are gone by now.
  while (waiting.length && !waiting[0].img.isConnected) waiting.shift();
  const next = waiting.shift();
  if (!next) return;
  if (waiting.length) requestAnimationFrame(drawNext);
  const src = cache.get(next.id) ?? renderer!(next.id);
  cache.set(next.id, src);
  next.img.src = src;
}
