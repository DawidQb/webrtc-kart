import type { ItemKind } from '../game/items';

/** Small hand-drawn SVG icons for the HUD item slot. */
export const ITEM_ICONS: Record<ItemKind, string> = {
  turbo: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 30 L24 8 L40 30 L31 30 L31 42 L17 42 L17 30 Z"
    fill="#ff9100" stroke="#fff3e0" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M18 34 h12 M18 38 h12" stroke="#ffe0b2" stroke-width="2"/></svg>`,
  oil: `<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="34" rx="18" ry="8" fill="#212121"/>
    <path d="M24 6 C30 16 34 21 34 26 A10 10 0 0 1 14 26 C14 21 18 16 24 6 Z" fill="#37474f"
    stroke="#b0bec5" stroke-width="2"/><ellipse cx="20" cy="24" rx="2.5" ry="4" fill="#cfd8dc" opacity="0.8"/></svg>`,
  puck: `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="17" fill="#ff1744"
    stroke="#ffcdd2" stroke-width="2.5"/><circle cx="24" cy="24" r="9" fill="none" stroke="#fff" stroke-width="2.5"/>
    <circle cx="24" cy="24" r="3" fill="#fff"/></svg>`,
};
