import { hip } from '../real-town/place';
import type { P2 } from '../real-town/roof';
import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { crown, hood, pierced, pipe, surround, type Opening, type Wall } from './relief';

/**
 * The town hall on the Rynek as it stands: a banded ground floor with arched windows, two floors
 * over it, and in the middle of the front eight square pillars carrying their own roof.
 */

const STONE = 0xe3d8c3;
const TRIM = 0xf0e8d8;
const FOOT = 0xb9b0a2;
const ROOF = 0xa8452e;
/** Heights: the plinth, the ground floor, and the two floors over it (m). */
const [BASE, GROUND, FLOOR] = [0.7, 4.5, 3.9];
const HEIGHT = BASE + GROUND + 2 * FLOOR;

/** Grooves between the courses of stone. */
function banded(w: Wall, holes: Opening[], y0: number, y1: number): void {
  const step = 0.52;
  for (let y = y0; y + 0.1 < y1; y += step) {
    const top = Math.min(y1, y + step - 0.05);
    let at = 0;
    const cut = holes
      .filter((h) => h.y0 - 0.2 < top && h.y1 + 0.2 > y)
      .map((h) => [h.u - h.w / 2 - 0.22, h.u + h.w / 2 + 0.22]);
    for (const [a, b] of [...cut, [w.length, w.length]]) {
      if (a - at > 0.05) w.block([at, y, a, top], 0.05, STONE, { code: CODE.material('plaster') });
      at = b;
    }
  }
}

function side(m: HdMasonry, [ax, az]: P2, b: P2, y: number, bays: number): void {
  const w = m.wall([ax, y - 1.5, az], b, HEIGHT + 1.5, STONE);
  const up = 1.5;
  const bw = w.length / bays;
  const at = (k: number) => (k + 0.5) * bw;
  const row = (y0: number, h: number, window: Opening['window'], arch?: number) =>
    Array.from({ length: bays }, (_, k): Opening => ({
      u: at(k),
      w: 1.25,
      y0: up + y0,
      y1: up + y0 + h,
      window,
      deep: 0.2,
      ...(arch && { arch }),
    }));
  const ground = row(BASE + 0.95, 2.5, 'archWhite', 0.25);
  const first = row(BASE + GROUND + 0.85, 2.15, 'lace');
  const second = row(BASE + GROUND + FLOOR + 0.8, 1.75, 'bars');
  w.block([0, 0, w.length, up + BASE], 0.08, FOOT, {
    code: CODE.material('concrete'),
    ends: false,
  });
  pierced(w, up + BASE, up + BASE + GROUND, ground);
  banded(w, ground, up + BASE, up + BASE + GROUND - 0.3);
  pierced(w, up + BASE + GROUND, up + BASE + GROUND + FLOOR, first);
  pierced(w, up + BASE + GROUND + FLOOR, w.height, second);
  w.block([0, up + BASE + GROUND - 0.26, w.length, up + BASE + GROUND], 0.14, TRIM);
  w.block([0, up + BASE + GROUND + 0.55, w.length, up + BASE + GROUND + 0.7], 0.07, TRIM);
  for (const h of ground) surround(w, h, 0.14, TRIM, 0.09);
  for (const h of first) {
    surround(w, h, 0.15, TRIM);
    hood(w, h.u, 0.95, h.y1 + 0.3, TRIM, 'flat');
  }
  for (const h of second) surround(w, h, 0.13, TRIM);
  crown(w, TRIM, true);
  pipe(w, 0.25, up, 0x8d9296);
}

export function hdTownHall(m: HdMasonry, y: number): void {
  // Four wings round a court; the front looks at the Rynek.
  const wing = (a: P2, b: P2, deep: number, front: number, back: boolean) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ex, ez] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const q = (u: number, v: number): P2 => [a[0] + ex * u + ez * v, a[1] + ez * u - ex * v];
    m.goto((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    side(m, a, b, y, front);
    const ends = Math.max(2, Math.round(deep / 3.4));
    side(m, b, q(l, deep), y, ends);
    side(m, q(0, deep), a, y, ends);
    if (back) side(m, q(l, deep), q(0, deep), y, front);
    hip(m, q(l / 2, deep / 2), l, deep, Math.atan2(ez, ex), y + HEIGHT, deep * 0.33, ROOF, 0.55);
  };
  const n: P2 = [0.912, 0.411];
  const t: P2 = [0.411, -0.912];
  // The front's middle, seen from the Rynek: its left end is the southern one.
  const c: P2 = [-23.6, -19.6];
  const on = (u: number, out: number): P2 => [
    c[0] + t[0] * u + n[0] * out,
    c[1] + t[1] * u + n[1] * out,
  ];
  wing(on(-20.5, 0), on(20.5, 0), 14, 13, true);
  wing([-34, 2.4], [-109, -32.6], 13, 20, true);
  wing([-83.9, -85.6], [-15.4, -42.8], 13, 20, true);
  m.goto(-84, -85);
  wing([-109, -32.6], [-84, -85.6], 12, 15, true);

  // The portico.
  m.goto(c[0], c[1]);
  const [W, OUT] = [21.6, 3];
  const face = m.wall([on(-W / 2, OUT)[0], y - 1.5, on(-W / 2, OUT)[1]], on(W / 2, OUT), 20, STONE);
  const up = 1.5;
  const bay = (W - 0.9) / 7;
  const u = (k: number) => 0.45 + k * bay;
  const deck = up + BASE + GROUND;
  const arches = Array.from({ length: 7 }, (_, k): Opening => ({
    u: u(k) + bay / 2,
    w: bay * 0.62,
    y0: up + 0.12,
    y1: deck - 0.75,
    window: k % 2 ? 'glassDoor' : 'archBrown',
    deep: 1.1,
    arch: 0.24,
  }));
  pierced(face, 0, deck, arches);
  banded(face, arches, up + 0.5, deck - 0.4);
  for (const h of arches) surround(face, h, 0.16, TRIM, 0.1);
  for (const s of [-1, 1]) {
    const [p, q] = [on((s * W) / 2, OUT), on((s * W) / 2, 0)];
    const [a, b] = s < 0 ? [q, p] : [p, q];
    const end = m.wall([a[0], y - 1.5, a[1]], b, deck, STONE);
    end.panel([0, 0, end.length, deck], 0);
    banded(end, [], up + 0.5, deck - 0.4);
  }
  // Its floor, the parapet between the pillars, the pillars and what they carry.
  const top = up + HEIGHT;
  const all = (y0: number, y1: number, out: number, hex = TRIM) =>
    face.block([-out, y0, W + out, y1], out, hex, { back: -OUT });
  all(deck - 0.3, deck, 0.18);
  for (let k = 0; k < 8; k++) {
    const p = u(k);
    const o = { back: -0.85 };
    face.block([p - 0.52, deck, p + 0.52, deck + 0.9], 0.08, TRIM, { back: -0.98 });
    face.block([p - 0.42, deck + 0.9, p + 0.42, top - 1.5], 0, STONE, o);
    face.block([p - 0.5, top - 1.75, p + 0.5, top - 1.5], 0.07, TRIM, { back: -0.95 });
    if (k < 7) {
      face.block([p + 0.52, deck + 0.75, p + bay - 0.52, deck + 0.9], -0.2, TRIM, { back: -0.5 });
      for (let i = 0; i < 7; i++) {
        const b = p + 0.72 + (i * (bay - 1.44)) / 6;
        face.block([b - 0.07, deck, b + 0.07, deck + 0.75], -0.28, TRIM, { back: -0.42 });
      }
    }
  }
  all(top - 1.5, top - 0.75, 0.04, STONE);
  all(top - 0.75, top - 0.62, 0.12);
  all(top - 0.3, top - 0.12, 0.3);
  all(top - 0.12, top + 0.12, 0.45);
  for (let k = 0; k < 44; k++) {
    const b = ((k + 0.5) / 44) * W;
    face.block([b - 0.09, top - 0.52, b + 0.09, top - 0.3], 0.22, TRIM, { back: 0.02 });
  }
  const over = on(0, -5.5);
  const turn = Math.atan2(t[1], t[0]);
  hip(m, over, W, 17, turn, y + HEIGHT + 0.12, 5.4, ROOF, 0.5);
  // Steps up to the doors.
  for (let k = 0; k < 3; k++)
    face.block([1 + k * 0.1, 0, W - 1 - k * 0.1, up + 0.12 - k * 0.14], 0.4 + k * 0.38, 0xa9a49a, {
      code: CODE.material('concrete'),
    });
}
