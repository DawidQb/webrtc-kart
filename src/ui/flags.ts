import type { Lang } from '../i18n';

/**
 * Hand-drawn SVG flags, all 3:2 in a 30x20 viewBox.
 * Ids inside SVGs are made unique per instance so several flags can share a page.
 */
let uid = 0;

const FLAGS: Record<Lang, (id: string) => string> = {
  // Poland: white over red.
  pl: () =>
    '<rect width="30" height="10" fill="#fff"/><rect y="10" width="30" height="10" fill="#dc143c"/>',

  // United Kingdom (Union Flag), drawn on a 2:1 grid and stretched to 3:2.
  en: (id) => `<g transform="scale(0.5 0.6667)">
    <clipPath id="${id}s"><rect width="60" height="30"/></clipPath>
    <clipPath id="${id}t"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z"/></clipPath>
    <g clip-path="url(#${id}s)">
      <rect width="60" height="30" fill="#012169"/>
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/>
      <path d="M0,0 L60,30 M60,0 L0,30" clip-path="url(#${id}t)" stroke="#c8102e" stroke-width="4"/>
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/>
      <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" stroke-width="6"/>
    </g></g>`,

  // Esperanto: green field, white square canton with a green five-pointed star.
  eo: () => `<rect width="30" height="20" fill="#009900"/><rect width="10" height="10" fill="#fff"/>
    <path fill="#009900" d="${star5(5, 5.25, 3.6)}"/>`,

  // Ido: sky-blue field with a white star (long upward point), per the standardised design.
  io: () => `<rect width="30" height="20" fill="#007fff"/>
    <path fill="#fff" d="M7.864,16.18 12.621,12.06 11.432,10 h2.379 L15,3.82 16.189,10 h2.379
      L17.379,12.06 22.136,16.18 16.189,14.12 15,16.18 13.811,14.12 Z"/>`,

  // Tanzania: green / blue split by a yellow-edged black diagonal.
  sw: (id) => `<clipPath id="${id}c"><rect width="30" height="20"/></clipPath>
    <g clip-path="url(#${id}c)">
      <path d="M0,20 V0 H30 Z" fill="#1eb53a"/><path d="M0,20 H30 V0 Z" fill="#00a3dd"/>
      <path d="M0,20 L30,0" stroke="#fcd116" stroke-width="7.9"/>
      <path d="M0,20 L30,0" stroke="#000" stroke-width="5.4"/>
    </g>`,
};

function star5(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.382;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(3)},${(cy + rad * Math.sin(a)).toFixed(3)}`);
  }
  return `M${pts.join(' L')} Z`;
}

export function flagSvg(lang: Lang): string {
  const id = `f${++uid}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" class="flag" aria-hidden="true">${FLAGS[lang](id)}</svg>`;
}
