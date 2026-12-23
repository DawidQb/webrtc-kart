import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { SIGHTS, type Sight } from '../malta';
import type { Noise, Projection, Rock, Track, World } from '../track';
import type { Mood } from '../track-mesh';

/** What takes part in the race on Malta: a day that goes by, and the Azure Window's fall. */

/** The Window is 28 m high; its span lies across the road, its pillar stands in the sea. */
export const ARCH = {
  height: 28,
  /** Clear height under the span. */
  clear: 19,
  /** The pillar's middle, metres to the left of the road, and its half width. */
  pillar: 21,
  half: 7.5,
  /** Where the cliff begins on the right. */
  cliff: -10.5,
  /** Thickness along the road. */
  depth: 13,
} as const;

/**
 * The Window begins to fall when the first of the people is this far from it (m), just as it
 * comes into sight round the bend …
 */
export const WARNING = 110;
/** … and its last stones have come to rest this much later (s). */
export const FALL = 3.4;

/** The boulders are on the road, and in the way, from this moment of the fall on (s). */
export const SOLID = FALL * 0.72;

/** Where boulders come to rest: metres past the Window, metres to the left, radius. */
export const RUBBLE: readonly (readonly [ds: number, d: number, r: number])[] = [
  [-13, 3.7, 2],
  [2, -3.6, 2.2],
  [5, 5.3, 1.3],
  [19, 3.4, 2.1],
];

/** The saluting battery: eight guns, one after another. */
export const GUNS = { count: 8, gap: 0.42, before: 34 } as const;

/** Fireworks: one every so many seconds, once the evening has come. */
export const SHOW = { from: 0.885, gap: 0.62, burn: 2.4 } as const;

export interface Rocket {
  /** Race clock at which it bursts. */
  at: number;
  x: number;
  y: number;
  z: number;
  hue: number;
  size: number;
}

/** Firework number `i` of the show that began at `start`. */
export function rocket(start: number, i: number): Rocket {
  const rnd = mulberry32(9000 + i);
  return {
    at: start + 1 + i * SHOW.gap + rnd() * 0.3,
    // Over the harbours on both sides of Valletta, and behind the finish.
    x: -20 + rnd() * 270,
    y: 78 + rnd() * 50,
    z: (i % 3 ? -180 : 40) + rnd() * 110,
    hue: rnd(),
    size: 25 + rnd() * 20,
  };
}

/** One moment of the day: how far the race is, the sky's colours, the light, the sun. */
interface Hour {
  at: number;
  mood: Required<Mood>;
  /** Are the lamps lit (0..1)? */
  lamps: number;
}

const hour = (
  at: number,
  [sky, skyTop, fog]: [number, number, number],
  [fogNear, fogFar]: [number, number],
  [sun, sunlight, skylight]: [number, number, number],
  dir: [number, number, number],
  lamps = 0,
): Hour => ({
  at,
  mood: { sky, skyTop, fog, fogNear, fogFar, sun, sunlight, skylight, dir },
  lamps,
});

/** From an early summer morning to the night of the festa. */
export const HOURS: Hour[] = [
  hour(0, [0xffe3c4, 0x5b9fdc, 0xf6dfc8], [260, 1500], [0xffdcaa, 2.5, 1.45], [75, 48, 30]),
  hour(0.16, [0xdcf0fb, 0x3588d8, 0xd4e9f4], [380, 1800], [0xfff1d8, 2.9, 1.6], [48, 84, 44]),
  hour(0.36, [0xd6eefc, 0x2a7dd2, 0xcfe7f4], [420, 1850], [0xfffaf0, 3.05, 1.65], [6, 96, 40]),
  hour(0.6, [0xdceefa, 0x2f80d0, 0xd6e8f0], [400, 1800], [0xfff3da, 2.9, 1.55], [-46, 80, 36]),
  hour(0.75, [0xffdfae, 0x4a8ccc, 0xf4d9b4], [320, 1600], [0xffd08a, 2.7, 1.35], [-80, 50, 26]),
  hour(
    0.85,
    [0xff9d5c, 0x5a5fa0, 0xe89a70],
    [260, 1400],
    [0xff9a55, 2.1, 1.1],
    [-88, 34, 14],
    0.45,
  ),
  hour(0.92, [0xb5608a, 0x23265c, 0x7b5480], [200, 1250], [0xd58ca0, 1.15, 1.05], [-70, 48, 4], 1),
  hour(1, [0x3a3f7c, 0x0b1034, 0x30356a], [180, 1200], [0x9fb0ff, 0.95, 1.1], [-50, 70, -20], 1),
];

const mixed = new THREE.Color();
const other = new THREE.Color();
const mix = (a: number, b: number, f: number) => mixed.setHex(a).lerp(other.setHex(b), f).getHex();

/** Sky, light and sun when this much of the race (0..1) has been driven. */
export function moodAt(progress: number): Required<Mood> & { lamps: number } {
  const p = Math.min(1, Math.max(0, progress));
  const next = Math.max(
    1,
    HOURS.findIndex((h) => h.at >= p),
  );
  const [a, b] = [HOURS[next - 1], HOURS[next]];
  const f = (p - a.at) / (b.at - a.at);
  const num = (x: number, y: number) => x + (y - x) * f;
  const [m, n] = [a.mood, b.mood];
  return {
    sky: mix(m.sky, n.sky, f),
    skyTop: mix(m.skyTop, n.skyTop, f),
    fog: mix(m.fog, n.fog, f),
    fogNear: num(m.fogNear, n.fogNear),
    fogFar: num(m.fogFar, n.fogFar),
    sun: mix(m.sun, n.sun, f),
    sunlight: num(m.sunlight, n.sunlight),
    skylight: num(m.skylight, n.skylight),
    dir: [0, 1, 2].map((i) => num(m.dir[i], n.dir[i])) as [number, number, number],
    lamps: num(a.lamps, b.lamps),
  };
}

export class Day implements World {
  time = 0;
  /** Fraction of the race driven by whoever leads it: the sun never turns back. */
  progress = 0;
  /** Race clock when the Window began to fall (null: it stands). */
  fell: number | null = null;
  /** Race clock when the guns began to fire (the last time), and the fireworks. */
  salute: number | null = null;
  show: number | null = null;
  /** Lap distance of every sight. */
  readonly at: Record<Sight, number>;
  private readonly rubble: Rock[];
  /** How far the first of the people is, in laps. */
  private human = 0;
  private bells: { at: number; x: number; z: number }[] = [];

  constructor(
    private readonly track: Track,
    readonly laps = track.def.laps ?? 1,
  ) {
    this.at = Object.fromEntries(
      Object.entries(SIGHTS).map(([k, [x, z]]) => [k, track.project(x, 10, z).s]),
    ) as Record<Sight, number>;
    this.rubble = RUBBLE.map(([ds, d, r]) => {
      const { x, z } = track.pointAt(this.at.window + ds, d);
      return { x, z, r };
    });
  }

  reset(): void {
    this.time = this.progress = this.human = 0;
    this.fell = this.salute = this.show = null;
    this.bells = [];
  }

  advance(time: number, leader: number, human = leader): void {
    this.time = time;
    this.progress = Math.max(this.progress, leader);
    const { length } = this.track;
    const before = this.human;
    this.human = Math.max(before, human * this.laps);
    /** Has the first of the people just come to lap distance `s` (on any lap, or on lap `on`)? */
    const reached = (s: number, on?: number) => {
      const f = s / length;
      const lap = Math.floor(this.human - f);
      return lap >= 0 && lap > Math.floor(before - f) && (on === undefined || lap === on);
    };
    if (reached(this.at.barrakka - GUNS.before)) this.salute = time;
    // It falls once, on the last lap.
    if (this.fell === null && this.human >= this.laps - 1 + (this.at.window - WARNING) / length)
      this.fell = time;
    if (this.show === null && this.progress >= SHOW.from) this.show = time;
    for (const [s, x, z] of [
      [this.at.mosta - 60, -160, 52],
      [this.at.marsaxlokk - 50, 280, 345],
      [this.at.mdina + 40, -165, 205],
    ])
      if (reached(s)) this.bells.push({ at: time, x, z });
  }

  /** Seconds since the Window began to fall (negative: it stands). */
  falling(time = this.time): number {
    return this.fell === null ? -1 : time - this.fell;
  }

  rocks(): readonly Rock[] {
    return this.falling() >= SOLID ? this.rubble : [];
  }

  get news() {
    const t = this.falling();
    return t >= 0 && t < 5 ? ('malta.window' as const) : null;
  }

  lift(): number {
    return 0;
  }

  /** Through the Blue Lagoon the road runs under the sea's level. */
  depth(p: Projection): number {
    return Math.max(0, -p.centerY);
  }

  push(): null {
    return null;
  }

  moves(): boolean {
    return false;
  }

  noises(before: number): Noise[] {
    const { time } = this;
    const now = (at: number) => at > before && at <= time;
    const out: Noise[] = [];
    if (this.salute !== null)
      for (let i = 0; i < GUNS.count; i++)
        if (now(this.salute + 0.01 + i * GUNS.gap)) out.push({ sound: 'gun', ...this.gun(i) });
    for (const b of this.bells) if (b.at === time) out.push({ sound: 'bell', x: b.x, z: b.z });
    if (this.fell === time) {
      const { x, z } = this.track.pointAt(this.at.window, 8);
      out.push({ sound: 'collapse', x, z });
    }
    if (this.show !== null) {
      const from = Math.max(0, Math.floor((before - this.show - 1.4) / SHOW.gap));
      for (let i = from; i <= from + 6; i++) {
        const r = rocket(this.show, i);
        if (now(r.at)) out.push({ sound: 'firework', x: r.x, z: r.z });
      }
    }
    return out;
  }

  /** Where gun `i` of the battery stands. */
  gun(i: number): { x: number; z: number } {
    const { x, z } = this.track.pointAt(this.at.barrakka + 12 + i * 4.4, 11.5);
    return { x, z };
  }
}
