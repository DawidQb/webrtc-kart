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
  bubble: `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="17" fill="#81d4fa" fill-opacity="0.35" stroke="#b3e5fc" stroke-width="2.5"/>
    <path d="M13 21 A12 12 0 0 1 21 12" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
    <path d="M34 31 A12 12 0 0 1 28 36" fill="none" stroke="#f48fb1" stroke-width="2.5" stroke-linecap="round"/></svg>`,
  hook: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 42 Q14 30 24 27" fill="none" stroke="#ffe082" stroke-width="3" stroke-dasharray="4 2.5"/>
    <path d="M24 27 L32 15 M36 7 A7 7 0 1 1 27 15" fill="none" stroke="#eceff1" stroke-width="4.5" stroke-linecap="round"/>
    <circle cx="24" cy="27" r="3.5" fill="#90a4ae" stroke="#eceff1" stroke-width="1.5"/></svg>`,
  spring: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 10 H36 M14 40 H34" stroke="#ffd54f" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M15 14 L33 19 L15 24 L33 29 L15 34 L31 37" fill="none" stroke="#eceff1" stroke-width="3.5"
    stroke-linejoin="round" stroke-linecap="round"/></svg>`,
  magnet: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 8 V24 A15 15 0 0 0 39 24 V8 H29 V24 A5 5 0 0 1 19 24 V8 Z" fill="#e53935" stroke="#ffcdd2"
    stroke-width="2"/><path d="M9 8 H19 V15 H9 Z M29 8 H39 V15 H29 Z" fill="#eceff1"/></svg>`,
  boomerang: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 8 C30 9 38 24 42 36 C42 41 36 41 34 37 C31 29 27 23 24 22 C21 23 17 29 14 37
    C12 41 6 41 6 36 C10 24 18 9 24 8 Z" fill="#ffa726" stroke="#ffe0b2" stroke-width="2.5" stroke-linejoin="round"/></svg>`,
  ghost: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 41 V22 A14 14 0 0 1 38 22 V41 L33 36 L28.5 41 L24 36 L19.5 41 L15 36 Z" fill="#eceff1"
    fill-opacity="0.9" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="19" cy="22" r="3" fill="#37474f"/><circle cx="29" cy="22" r="3" fill="#37474f"/></svg>`,
  decoy: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 6 L40 14 V33 L24 42 L8 33 V14 Z" fill="#7c4dff" fill-opacity="0.75" stroke="#d1c4e9"
    stroke-width="2.5" stroke-linejoin="round"/><path d="M8 14 L24 22 L40 14 M24 22 V42" fill="none" stroke="#d1c4e9"
    stroke-width="2"/><path d="M15 26 L20 30 M20 26 L15 30 M28 30 L33 26 M28 26 L33 30" stroke="#ffeb3b" stroke-width="2.5"
    stroke-linecap="round"/></svg>`,
  swap: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 18 H34 M27 10 L36 18 L27 26" fill="none" stroke="#ff80ab" stroke-width="4.5"
    stroke-linecap="round" stroke-linejoin="round"/><path d="M40 33 H14 M21 25 L12 33 L21 41" fill="none" stroke="#80d8ff"
    stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  ramp: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M5 39 H41 V14 Z" fill="#ff7043" stroke="#ffe0b2" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M14 39 L19 29 M23 39 L29 22 M32 39 L38 17" stroke="#ffd54f" stroke-width="3.5"/>
    <path d="M9 24 L22 13 M15 11 L23 12 L22 20" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"
    stroke-linejoin="round"/></svg>`,
};
