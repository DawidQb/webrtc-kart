import { ROSE, SCROLLS, type Box, type Carver } from './carver';

/** Sections of mouldings, and things made of several of them, that more than one house has. */

export const IRON = 0x1b1d20;
/** Under a balcony: a bracket that runs back to the wall in a hollow curve. */
export const BRACKET: [down: number, out: number][] = [
  [0, 1],
  [0.08, 0.98],
  [0.2, 0.7],
  [0.4, 0.42],
  [0.65, 0.22],
  [0.9, 0.12],
  [1, 0.02],
];
/** A little pillar with a belly. */
export const VASE: [down: number, radius: number][] = [
  [0, 0.09],
  [0.1, 0.09],
  [0.16, 0.05],
  [0.5, 0.065],
  [0.82, 0.05],
  [0.9, 0.09],
  [1, 0.09],
];

/** Under the great cornice of the theatre: a bracket with a drop at its foot. */
export const MODILLION: [down: number, out: number][] = [
  [0, 1],
  [0.2, 1],
  [0.36, 0.82],
  [0.48, 0.36],
  [0.6, 0.26],
  [0.85, 0.28],
  [1, 0.06],
];
/** What the rain from a roof runs together in. */
export const HOPPER: [down: number, radius: number][] = [
  [0, 0.17],
  [0.3, 0.2],
  [0.45, 0.17],
  [1, 0.08],
];
/** Under a sill: a little bracket with a drop at its foot. */
export const DROP: [down: number, out: number][] = [
  [0, 1],
  [0.35, 1],
  [0.5, 0.6],
  [0.75, 0.55],
  [1, 0.1],
];
/** A lion's head: a mane, and a muzzle that stands out of it. */
export const LION: [radius: number, out: number][] = [
  [0, 1],
  [0.25, 0.95],
  [0.42, 0.6],
  [0.7, 0.55],
  [0.9, 0.4],
  [1, 0],
];
/** A dish: hollow in its middle. */
export const DOME_IN: [radius: number, out: number][] = [
  [0, 1],
  [0.4, 0.85],
  [0.75, 0.4],
  [1, 0],
];
/** The foot of a column that is carved all round. */
export const DRUM: [down: number, radius: number][] = [
  [0, 0.17],
  [0.05, 0.2],
  [0.12, 0.17],
  [0.5, 0.19],
  [0.88, 0.17],
  [0.94, 0.21],
  [1, 0.21],
];
/** Half of a shell standing on a cornice. */
export const SHELL: [radius: number, out: number][] = [
  [0, 1],
  [0.3, 0.7],
  [0.9, 0.9],
  [1, 0],
];
/** The moulding round an arch: its width, and how far out it stands (m). */
export const archivolt = (wide: number, out: number): [across: number, out: number][] => [
  [wide, 0],
  [wide, out],
  [wide * 0.75, out],
  [wide * 0.65, out * 0.65],
  [wide * 0.3, out * 0.65],
  [wide * 0.2, out * 0.35],
  [0, out * 0.35],
  [0, 0],
];
/** What an arch springs from. */
export const impost = (t: number, b: number, out: number): [y: number, out: number][] => [
  [t, 0],
  [t + (b - t) * 0.05, out],
  [t + (b - t) * 0.45, out],
  [t + (b - t) * 0.55, out * 0.5],
  [b, out * 0.4],
  [b, 0],
];

/** A balcony with an iron railing, `[left, rail, right, floor]`, its floor on brackets. */
export function balcony(
  c: Carver,
  [l, rail, r, floor]: Box,
  out: number,
  {
    thick = 1.3,
    foot = 4.5,
    at = [0.06, 0.5, 0.94],
    wide = 0.12,
    form = BRACKET,
    iron = true,
    stone,
    ...railing
  }: {
    /** Its floor and its brackets (%), and where they are (0..1). */
    thick?: number;
    foot?: number;
    at?: number[];
    /** How wide a bracket is (m), its form, and whether it is of iron or of stone. */
    wide?: number;
    form?: [down: number, out: number][];
    iron?: boolean;
    /** Where in the picture its colour is, if not at its own place. */
    stone?: [x: number, y: number];
  } & Parameters<Carver['railing']>[2] = {},
): void {
  c.slab([l, floor, r, floor + thick], out);
  const inset = 0.08 / c.mx;
  c.railing([l + inset, rail, r - inset, floor], out - 0.06, railing);
  const w = wide / 2 / c.mx;
  const under = () => {
    for (const f of at) {
      const x = l + (r - l) * f;
      c.console([x - w, floor + thick, x + w, floor + thick + foot], out * 0.85, form);
    }
  };
  if (iron || stone) c.dyed(stone ?? IRON, under);
  else under();
}

/** A balcony of stone, `[left, rail, right, floor]`: balusters between posts, and consoles. */
export function stoneBalcony(
  c: Carver,
  [l, rail, r, floor]: Box,
  out: number,
  {
    n,
    posts,
    thick,
    foot,
    at,
    wide,
  }: { n: number; posts: number[]; thick: number; foot: number; at: number[]; wide: number },
): void {
  c.slab([l, floor, r, floor + thick], out);
  const inset = 0.1 / c.mx;
  c.balustrade([l + inset, rail, r - inset, floor], out - 0.1, { n, posts, sides: 3, post: 0.26 });
  const w = wide / 2 / c.mx;
  for (const f of at) {
    const x = l + (r - l) * f;
    c.console([x - w, floor + thick, x + w, floor + thick + foot], out * 0.82, SCROLLS);
  }
}

/** A mask or a shield, `w` and `h` (%) from its middle, between leaves that reach `reach` far. */
export function cartouche(
  c: Carver,
  x: number,
  y: number,
  w: number,
  h: number,
  reach: number,
): void {
  c.on(0.05, () => {
    c.boss([x - w, y - h, x + w, y + h], 0.18, LION, 12);
    c.small(() => {
      const near = reach - w;
      for (const s of [-1, 1])
        for (const [f, d, q] of [
          [0.12, 0.35, 0.3],
          [0.38, 0.1, 0.26],
          [0.62, 0.35, 0.22],
          [0.86, 0.2, 0.16],
        ]) {
          const cx = x + s * (w + near * f);
          const cy = y + h * d;
          c.boss([cx - near * q, cy - h * q * 1.4, cx + near * q, cy + h * q * 1.4], 0.09, ROSE, 7);
        }
    });
  });
}
