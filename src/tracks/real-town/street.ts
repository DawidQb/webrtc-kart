import type { Masonry } from './masonry';

/** A café table under a parasol. */
export function parasol(m: Masonry, x: number, g: number, z: number, hex = 0xf6f1e4): void {
  m.box(x, g, z, [0.08, 2.5, 0.08], 0, 'wood', 0x8a6a4a);
  m.box(x, g, z, [1, 0.74, 1], 0.4, 'wood', 0x6b4a34);
  const [r, top] = [1.75, g + 2.95];
  for (let k = 0; k < 8; k++) {
    const [a, b] = [k, k + 1].map((q) => (q / 8) * Math.PI * 2);
    const p = [
      [x, top, z],
      [x + Math.cos(b) * r, g + 2.3, z + Math.sin(b) * r],
      [x + Math.cos(a) * r, g + 2.3, z + Math.sin(a) * r],
    ];
    const uv = [
      [0.1, 0.2],
      [0, 0],
      [0.2, 0],
    ];
    m.face(p, uv, 'plaster', hex);
    m.face([p[0], p[2], p[1]], uv, 'plaster', 0xb9b3a4);
  }
}

/** A wooden bench on iron legs, along `a`. */
export function bench(m: Masonry, x: number, g: number, z: number, a: number): void {
  m.box(x, g + 0.4, z, [2, 0.08, 0.5], a, 'wood', 0x9a7450);
  m.box(
    x + Math.sin(a) * -0.25,
    g + 0.55,
    z + Math.cos(a) * 0.25,
    [2, 0.45, 0.06],
    a,
    'wood',
    0x9a7450,
  );
  for (const s of [-0.8, 0.8])
    m.box(x + Math.cos(a) * s, g, z + Math.sin(a) * s, [0.08, 0.42, 0.5], a, 'sheet', 0x25292b);
}
