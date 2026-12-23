import * as THREE from 'three';
import { arch, type Kit, rect } from '../kit';
import { laneTable } from '../soup';
import type { Terrain } from '../terrain';
import type { Track } from '../track';

/** Globigerina limestone, from fresh to weathered: all of Malta is built of it. */
export const STONE = [0xe3cd98, 0xdcc48c, 0xe8d6a8, 0xd6bc82, 0xeadbb4, 0xdfc793] as const;
/** The painted wood of enclosed balconies (gallariji), doors and shutters. */
export const PAINT = [
  0x1f6b45, 0xa3262a, 0x1d4f91, 0x7a4a26, 0x2a8a86, 0xc9962c, 0x5b2f4f, 0x2f7f4f,
] as const;
const GLASS = 0x33424b;

export const pick = <T>(list: readonly T[], rnd: () => number): T =>
  list[Math.floor(rnd() * list.length)];

/** Everything the buildings are put into: stone and wood, and the panes that light up at dusk. */
export interface Site {
  t: Track;
  k: Kit;
  lit: Kit;
  terrain: Terrain;
  rnd: () => number;
}

/** Work in a frame beside the road: `d` metres to the left of it, turned to face it. */
export function beside(
  { t, k, lit }: Pick<Site, 't' | 'k' | 'lit'>,
  s: number,
  d: number,
  fn: () => void,
  y = t.pointAt(s).y,
): void {
  const p = t.pointAt(s, d);
  const ry = p.yaw + (Math.sign(d) * Math.PI) / 2;
  k.at(p.x, y, p.z, ry, () => lit.at(p.x, y, p.z, ry, fn));
}

/** Work in a frame on the road, facing the karts that come (+x is their left). */
export function across(
  { t, k, lit }: Pick<Site, 't' | 'k' | 'lit'>,
  s: number,
  fn: () => void,
): void {
  const p = t.pointAt(s);
  k.at(p.x, p.y, p.z, p.yaw, () => lit.at(p.x, p.y, p.z, p.yaw, fn));
}

/** A window with its stone surround; some have a lamp behind the pane at night. */
export function pane(
  { k, lit, rnd }: Pick<Site, 'k' | 'lit' | 'rnd'>,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  glow = 0.45,
): void {
  if (rnd() < glow) lit.box(w, h, 0.05, pick([0xffd58a, 0xffc56b, 0xffe3ae], rnd), x, y, z - 0.03);
  else k.box(w, h, 0.05, GLASS, x, y, z - 0.03);
}

/** An enclosed wooden balcony: panelled below, glazed above, on stone corbels. */
export function gallarija(
  site: Pick<Site, 'k' | 'lit' | 'rnd'>,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  hex: number,
): void {
  const { k } = site;
  const deep = 0.85;
  k.box(w, h, deep, hex, x, y, z - deep / 2);
  k.box(w + 0.2, 0.18, deep + 0.15, hex, x, y + h, z - deep / 2);
  k.detail(() => {
    for (const s of [-1, 1])
      k.box(0.22, 0.5, 0.6, STONE[1], x + s * (w / 2 - 0.3), y - 0.5, z - 0.3);
    const n = Math.max(2, Math.round(w / 0.75));
    const step = w / n;
    for (let i = 0; i < n; i++)
      pane(site, step - 0.16, h * 0.44, x - w / 2 + (i + 0.5) * step, y + h * 0.48, z - deep, 0.6);
    k.box(w - 0.2, 0.06, 0.04, 0xf4ead2, x, y + h * 0.4, z - deep - 0.02);
  });
}

export interface HouseOptions {
  floors: number;
  depth?: number;
  hex?: number;
  /** How often a floor has a balcony of the enclosed kind. */
  balconies?: number;
  /** Height of a floor (m). */
  storey?: number;
  /** Open balconies and plain walls: a block of flats by the sea. */
  flats?: boolean;
}

/** A Maltese house, `w` metres wide, its door on the -z side, its back `depth` metres behind. */
export function townhouse(site: Site, w: number, o: HouseOptions): number {
  const { k, rnd } = site;
  const { floors, depth = 9, balconies = 0.55, storey = 3.5, flats = false } = o;
  const hex = o.hex ?? pick(STONE, rnd);
  const H = floors * storey + 0.5;
  const paint = pick(PAINT, rnd);
  k.box(w, H + 4, depth, hex, 0, -4, depth / 2);
  k.box(w + 0.25, 0.3, 0.5, STONE[4], 0, H - 0.9, -0.02);
  // Things on the roof: a stair head, a water tank, an aerial.
  if (rnd() < 0.6) k.box(2.4, 2.2, 2.6, hex, (rnd() - 0.5) * (w - 3), H, depth * 0.6);
  k.detail(() => {
    if (rnd() < 0.5) k.cyl(0.6, 0.6, 1.3, 7, 0xd8d8d4, (rnd() - 0.5) * (w - 2), H, depth * 0.35);
    const door = (rnd() < 0.5 ? -1 : 1) * w * 0.22;
    k.slab(arch(1.5, 2.9), 0.12, STONE[4], door, 0, 0);
    k.slab(arch(1.15, 2.6), 0.12, paint, door, 0, -0.05);
    pane(site, 1.1, 1.4, -door, 1.1, 0, 0.3);
    k.box(1.5, 0.14, 0.2, STONE[4], -door, 2.6, -0.05);
    const n = Math.max(1, Math.round(w / 2.7));
    for (let f = 1; f < floors; f++) {
      const y = f * storey + 0.7;
      if (flats) {
        k.box(w * 0.86, 0.16, 1.3, 0xf3efe6, 0, y - 0.5, -0.65);
        k.box(w * 0.86, 0.85, 0.05, 0xbfd6dc, 0, y - 0.34, -1.28);
      }
      const wide = !flats && rnd() < balconies;
      if (wide) {
        const bw = Math.min(w - 1, 1.9 + rnd() * 1.6);
        gallarija(site, bw, 2.5, 0, y - 0.35, 0, rnd() < 0.7 ? paint : pick(PAINT, rnd));
      }
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5 - n / 2) * (w / n);
        if (wide && Math.abs(x) < 2.6) continue;
        k.box(1.4, 2, 0.08, STONE[4], x, y - 0.2, 0);
        pane(site, 1, 1.7, x, y, -0.04);
        if (!flats) for (const e of [-1, 1]) k.box(0.45, 1.7, 0.08, paint, x + e * 0.78, y, -0.07);
      }
    }
  });
  return H;
}

export interface Frontage extends Omit<HouseOptions, 'floors'> {
  /** Lap distances where the row begins and ends, and its side (1: left, -1: right). */
  from: number;
  to: number;
  side: 1 | -1;
  setback?: number;
  floors: [number, number];
  /** Share of plots left empty. */
  gaps?: number;
  width?: [number, number];
}

/** Rows of houses along the road, wherever there is room between it and the sights. */
export function rows(
  site: Site,
  list: Frontage[],
  taken: (x: number, z: number, margin: number) => boolean,
): THREE.Vector3[] {
  const { t, terrain, rnd } = site;
  const near = laneTable([t], 40);
  const built: THREE.Vector3[] = [];
  for (const f of list) {
    const { setback = 1.7, gaps = 0, width = [6, 9], depth = 9 } = f;
    for (let s = f.from; s < f.to;) {
      const w = width[0] + rnd() * (width[1] - width[0]);
      const at = s + w / 2;
      s += w + 0.1;
      if (rnd() < gaps) continue;
      const d = f.side * (t.wallOffset + setback);
      const p = t.pointAt(at, d);
      const ry = p.yaw + (f.side * Math.PI) / 2;
      // Its corners and walls, in the world: +x across the facade, +z to the back.
      const spots: [number, number][] = [];
      for (let a = 0; a <= 4; a++)
        for (let b = 0; b <= 4; b++) {
          const [x, z] = [(a / 4 - 0.5) * w, (b / 4) * (depth + 1) - 1];
          spots.push([
            p.x + x * Math.cos(ry) + z * Math.sin(ry),
            p.z - x * Math.sin(ry) + z * Math.cos(ry),
          ]);
        }
      if (spots.some(([x, z]) => near(x, z).d < t.wallOffset + 0.6 || taken(x, z, 1))) continue;
      if (spots.some(([x, z]) => terrain.heightAt(x, z) < 0.2)) continue;
      if (built.some((q) => spots.some(([x, z]) => Math.hypot(q.x - x, q.z - z) < 3.4))) continue;
      const floors = f.floors[0] + Math.floor(rnd() * (f.floors[1] - f.floors[0] + 1));
      const y = Math.min(...[at - w / 2, at, at + w / 2].map((q) => t.pointAt(q).y));
      beside(site, at, d, () => townhouse(site, w, { ...f, floors }), y);
      built.push(new THREE.Vector3(...[spots[12][0], y, spots[12][1]]));
    }
  }
  return built;
}

/** A wall of big stones with a sloping foot, as round Malta's fortresses. */
export function bastion(k: Kit, w: number, h: number, depth: number, hex: number, x = 0, z = 0) {
  const top = depth * 0.8;
  k.slab(
    [
      [-depth / 2, -4],
      [depth / 2, -4],
      [depth / 2, 0],
      [top / 2, h],
      [-top / 2, h],
      [-depth / 2, 0],
    ],
    w,
    hex,
    x,
    0,
    z,
    Math.PI / 2,
  );
  k.box(w + 0.1, 0.45, top + 0.7, STONE[4], x, h * 0.8, z);
  k.box(w, 0.9, 0.7, hex, x, h, z - top / 2 + 0.35);
}

/** A Maltese church front: two bell towers, a pediment, and a dome behind if there is one. */
export function church(
  site: Site,
  {
    w,
    h,
    tower,
    depth,
    dome = 0,
    hex = STONE[0] as number,
    red = false,
  }: {
    w: number;
    h: number;
    tower: number;
    depth: number;
    dome?: number;
    hex?: number;
    red?: boolean;
  },
): void {
  const { k } = site;
  const tw = w * 0.26;
  k.box(w, h + 4, depth, hex, 0, -4, depth / 2);
  k.box(w + 0.6, 0.5, 0.9, STONE[4], 0, h * 0.62, 0);
  k.box(w + 0.6, 0.6, 1, STONE[4], 0, h, 0);
  k.slab(
    [
      [-w * 0.24, 0],
      [w * 0.24, 0],
      [0, h * 0.2],
    ],
    0.9,
    STONE[4],
    0,
    h + 0.5,
    0,
  );
  for (const e of [-1, 1]) {
    const x = e * (w / 2 - tw / 2);
    k.box(tw, tower - h, tw, hex, x, h, tw / 2);
    k.box(tw + 0.5, 0.4, tw + 0.5, STONE[4], x, tower - 0.2, tw / 2);
    // A cap over the bells.
    k.lathe(
      [
        [tw * 0.44, 0],
        [tw * 0.42, tw * 0.24],
        [tw * 0.24, tw * 0.46],
        [0.12, tw * 0.6],
        [0.08, tw * 0.95],
        [0, tw],
      ],
      8,
      red ? 0xb5402f : STONE[1],
      x,
      tower + 0.2,
      tw / 2,
    );
    k.detail(() => {
      k.slab(arch(tw * 0.4, (tower - h) * 0.6), 0.1, 0x3b3226, x, h + (tower - h) * 0.18, -0.02);
      k.add(
        new THREE.CylinderGeometry(tw * 0.08, tw * 0.17, tw * 0.3, 7).translate(
          x,
          h + (tower - h) * 0.45,
          -0.12,
        ),
        0x8a6b2e,
      );
      // Clocks: one tells the time, the other is painted, to confuse the devil.
      k.add(
        new THREE.CylinderGeometry(tw * 0.2, tw * 0.2, 0.12, 12)
          .rotateX(Math.PI / 2)
          .translate(x, h * 0.82, -0.05),
        0xf6f2e6,
      );
      k.box(0.07, tw * 0.15, 0.05, 0x222222, x, h * 0.82, -0.14);
      k.box(tw * 0.12, 0.07, 0.05, 0x222222, x + tw * 0.05, h * 0.82, -0.14);
    });
  }
  k.detail(() => {
    k.slab(arch(w * 0.17, h * 0.44), 0.16, STONE[4], 0, 0, -0.03);
    k.slab(arch(w * 0.12, h * 0.38), 0.16, 0x5a3a22, 0, 0, -0.1);
    for (const x of [-0.135, 0.135, -0.23, 0.23])
      k.box(w * 0.025, h, 0.4, STONE[4], x * w, 0, -0.1);
    site.lit.slab(arch(w * 0.1, h * 0.22), 0.08, 0xffd58a, 0, h * 0.68, -0.05);
  });
  if (dome)
    k.at(0, h, depth * 0.66, 0, () => {
      k.cyl(dome, dome, dome * 0.6, 12, hex);
      k.lathe(domeProfile(dome), 16, red ? 0xb5402f : 0xcfb583, 0, dome * 0.6);
    });
}

/** The outline of a dome of radius r with its lantern. */
export function domeProfile(r: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= 7; i++) {
    const a = (i / 7) * 1.42;
    out.push([Math.cos(a) * r, Math.sin(a) * r * 1.12]);
  }
  const y = r * 1.1;
  return [
    ...out,
    [r * 0.15, y],
    [r * 0.14, y + r * 0.3],
    [r * 0.17, y + r * 0.31],
    [r * 0.03, y + r * 0.5],
    [r * 0.02, y + r * 0.72],
    [0, y + r * 0.73],
  ];
}

/** A gate over the road: `open` metres clear between its piers, `clear` metres high. */
export function gate(
  site: Site,
  {
    open,
    clear,
    w,
    h,
    depth,
    hex = STONE[0] as number,
  }: { open: number; clear: number; w: number; h: number; depth: number; hex?: number },
): void {
  const { k } = site;
  k.slab(rect(w, h + 3, 0, -3), depth, hex, 0, 0, 0, 0, [
    [...arch(open, clear + 2.9, 0, -2.9, 10)] as [number, number][],
  ]);
  k.box(w + 0.8, 0.6, depth + 0.8, STONE[4], 0, h);
  k.detail(() => {
    for (const z of [-1, 1])
      for (const x of [-1, 1])
        for (const e of [open / 2 + 1, w / 2 - 0.8])
          k.box(0.9, h, 0.35, STONE[4], x * e, 0, z * (depth / 2 + 0.1));
  });
}
