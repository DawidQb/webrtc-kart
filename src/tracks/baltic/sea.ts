import { PLACES } from '../baltic';
import type { Noise, Projection, Track, World } from '../track';
import data from './data.json';

/**
 * The sea of the Baltic track: waves, tide-less water level and weather. Pure functions of the
 * race clock and of how far the race has got, so that every device in a race sees the same sea.
 *
 * What is measured, and what is chosen:
 * - The highest water: +1.44 m above the mean sea level, the most the gauge in Gdańsk has shown
 *   (November 2004). On Polish gauges the mean sea level reads 500 cm.
 * - Waves: the monthly mean significant height in the basin of Gdańsk is 0.8–1.6 m (the second
 *   lap); in the worst storms it came to nearly 4 m off the port of Gdańsk. The third lap's
 *   2.5 m is a choice in between, for a pier in shallower water.
 * - How long and how fast the waves are follows from their period and the depth (`waveNumber`).
 * - The depth of the bay, and how steep the beach is, are round figures.
 */
export const SURGE = 1.44;
/** What a Polish tide gauge reads at the mean sea level (cm). */
export const GAUGE_ZERO = 500;
const G = 9.81;
/** Depth of the water off the pier's head (m), for the speed of the waves. */
const DEPTH = 6;
/** The sea bed falls, and the beach rises, by this much per metre from the waterline. */
export const BED_SLOPE = 1 / 75;
export const BEACH_SLOPE = 1 / 50;
/** A wave breaks where it is higher than 0.78 of the depth (half of it above the mean). */
const BREAKING = 0.78 / 2;

/** Wave number (rad/m) of waves with period T on water `depth` deep: ω² = g k tanh(k h). */
export function waveNumber(period: number, depth: number): number {
  const w = (2 * Math.PI) / period;
  let k = (w * w) / G;
  for (let i = 0; i < 60; i++) k = 0.5 * (k + (w * w) / (G * Math.tanh(k * depth)));
  return k;
}

export interface Weather {
  /** 0 = a summer day … 1 = overcast and raining. */
  clouds: number;
  /** 0 = calm … 1 = the storm at its height. */
  storm: number;
  /** Sea level above the mean (m). */
  level: number;
  /** Significant wave height (m). */
  waves: number;
  /** Wind (Beaufort). */
  wind: number;
}

/** The weather as the race goes on: fraction of the race driven → what it is like. */
const COURSE: [at: number, w: Weather][] = [
  [0, { clouds: 0, storm: 0, level: 0, waves: 0.2, wind: 2 }],
  [0.3, { clouds: 0.05, storm: 0, level: 0.02, waves: 0.25, wind: 3 }],
  [0.42, { clouds: 0.55, storm: 0.1, level: 0.2, waves: 0.8, wind: 5 }],
  [0.6, { clouds: 0.7, storm: 0.25, level: 0.45, waves: 1.2, wind: 6 }],
  [0.72, { clouds: 1, storm: 0.85, level: 1.1, waves: 2.3, wind: 9 }],
  [0.82, { clouds: 1, storm: 1, level: SURGE, waves: 2.5, wind: 10 }],
];

export function weatherAt(progress: number): Weather {
  const last = COURSE[COURSE.length - 1];
  if (progress >= last[0]) return last[1];
  const i = Math.max(0, COURSE.findIndex(([at]) => at > progress) - 1);
  const [a, wa] = COURSE[i];
  const [b, wb] = COURSE[i + 1];
  const f = Math.min(1, Math.max(0, (progress - a) / (b - a)));
  const mix = (key: keyof Weather) => wa[key] + (wb[key] - wa[key]) * f;
  return {
    clouds: mix('clouds'),
    storm: mix('storm'),
    level: mix('level'),
    waves: mix('waves'),
    wind: mix('wind'),
  };
}

/** The forecast in three words: what the HUD announces when it changes. */
export type Stage = 'calm' | 'clouds' | 'storm';
export function stageOf(w: Weather): Stage {
  return w.storm > 0.5 ? 'storm' : w.clouds > 0.4 ? 'clouds' : 'calm';
}

// --- waves ---

/** Northerly storms do the damage here: the waves come from the north-north-east. */
export const WAVE_DIR = { x: -0.32, z: 0.947 };

interface Train {
  kx: number;
  kz: number;
  /** Angular frequency. */
  w: number;
  phase: number;
  /** Its share of the wave's energy on a calm day and in the storm. */
  calm: number;
  storm: number;
}

const TRAINS: Train[] = [
  { period: 3.6, turn: 0.5, phase: 0.4, calm: 0.7, storm: 0.1 },
  { period: 5, turn: -0.35, phase: 2.1, calm: 0.25, storm: 0.25 },
  { period: 6.6, turn: 0.06, phase: 4, calm: 0.05, storm: 0.65 },
].map(({ period, turn, phase, calm, storm }) => {
  const k = waveNumber(period, DEPTH);
  const a = Math.atan2(WAVE_DIR.z, WAVE_DIR.x) + turn;
  return {
    kx: k * Math.cos(a),
    kz: k * Math.sin(a),
    w: (2 * Math.PI) / period,
    phase,
    calm,
    storm,
  };
});

/** Amplitudes of the trains: together they have the significant height Hs = 4 √(Σ a² / 2). */
export function amplitudes(w: Weather): number[] {
  const total = w.waves / (2 * Math.SQRT2);
  return TRAINS.map((t) => total * Math.sqrt(t.calm + (t.storm - t.calm) * w.storm));
}

/** Height of the open sea's waves above the water level at (x, z). */
export function swell(x: number, z: number, time: number, amp: readonly number[]): number {
  let y = 0;
  for (let i = 0; i < TRAINS.length; i++) {
    const t = TRAINS[i];
    y += amp[i] * Math.sin(t.kx * x + t.kz * z - t.w * time + t.phase);
  }
  return y;
}

// --- the shore ---

const SHORE = data.shore as [number, number][];

/** Distance from the mean waterline (m): positive out at sea, negative on land. */
export function offshore(x: number, z: number): number {
  let best = Infinity;
  let sign = 1;
  for (let i = 0; i + 1 < SHORE.length; i++) {
    const [ax, az] = SHORE[i];
    const ex = SHORE[i + 1][0] - ax;
    const ez = SHORE[i + 1][1] - az;
    const f = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    const dx = x - ax - ex * f;
    const dz = z - az - ez * f;
    const d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      // The shore runs from north to south: the sea is on its left, in the east.
      sign = dx * ez - dz * ex >= 0 ? 1 : -1;
    }
  }
  return sign * Math.sqrt(best);
}

/** Height of the land (the beach, then the town behind it) or the sea bed. */
export function landHeight(off: number): number {
  if (off >= 0) return -off * BED_SLOPE;
  const inland = -off;
  const t = Math.min(1, Math.max(0, (inland - 62) / 36));
  const beach = Math.min(inland, 98) * BEACH_SLOPE;
  return beach + (3.45 - beach) * t * t * (3 - 2 * t);
}

/** How much of the waves is left where the bed is `depth` m below the water. */
export function breaking(depth: number, amp: number): number {
  return depth <= 0 ? 0 : Math.min(1, (BREAKING * depth) / Math.max(amp, 1e-3));
}

// --- the race ---

/** Waves that break over the pier and the breakwater: every so many metres, one after another. */
export const BREAKERS = {
  spacing: 46,
  /** Half the length of road that one sweeps. */
  reach: 8,
  /** Every third wave is big enough. */
  period: 3 * 6.6,
  /** The water rises beside the road this long before it sweeps across (s). */
  warning: 1.1,
  sweep: 1.2,
  push: 46,
} as const;

/** How the pontoon takes the waves: it is long, and lies behind the breakwater. */
const PONTOON = 0.6;

export class Sea implements World {
  time = 0;
  /** Fraction of the race driven by whoever leads it: the weather never turns back. */
  progress = 0;
  weather: Weather = weatherAt(0);
  amp: number[] = amplitudes(this.weather);
  /** Lap distances where waves break over the road. */
  readonly breakers: { s: number; phase: number }[] = [];
  private readonly floats: [number, number, number, number];

  constructor(private readonly track: Track) {
    const at = ([x, z]: readonly [number, number]) => track.project(x, 2, z).s;
    this.floats = [
      at(PLACES.pontoonFrom),
      at(PLACES.floatFrom),
      at(PLACES.floatTo),
      at(PLACES.pontoonTo),
    ];
    const from = at(PLACES.pierWater) + 60;
    const to = at(PLACES.breakwaterTo) - 20;
    for (let s = from, i = 0; s < to; s += BREAKERS.spacing, i++)
      this.breakers.push({ s, phase: ((i * 5) % 8) / 8 });
  }

  reset(): void {
    this.progress = this.time = 0;
    this.advance(0, 0);
  }

  /** The race clock (s), and how much of the race its leader has driven (0..1). */
  advance(time: number, progress: number): void {
    this.time = time;
    this.progress = Math.max(this.progress, progress);
    this.weather = weatherAt(this.progress);
    this.amp = amplitudes(this.weather);
  }

  /** 0 where the road stands on the ground … 1 where it floats. */
  floating(s: number): number {
    const [a, b, c, d] = this.floats;
    if (s <= a || s >= d) return 0;
    return s < b ? smooth((s - a) / (b - a)) : s > c ? smooth((d - s) / (d - c)) : 1;
  }

  liftAt(p: Projection, time: number): number {
    if (this.track.onDetour(p.index)) return 0;
    const f = this.floating(p.s);
    if (f === 0) return 0;
    const at = this.track.pointAt(p.s, 0);
    return f * (this.weather.level + PONTOON * swell(at.x, at.z, time, this.amp));
  }

  lift(p: Projection): number {
    return this.liftAt(p, this.time);
  }

  /** Waves run up the sand and back: the water's edge moves up and down. */
  runUp(z: number, time = this.time): number {
    return this.weather.waves * 0.06 * (1 + Math.sin(time * 0.95 + z * 0.045));
  }

  depth(p: Projection): number {
    if (this.track.onDetour(p.index) || this.floating(p.s) > 0) return 0;
    if (p.centerY > SURGE + 1) return this.push(p) ? 0.3 : 0;
    return Math.max(0, this.weather.level + this.runUp(this.track.pointAt(p.s).z) - p.centerY);
  }

  /** How strongly waves break over the road (0: not yet a storm). */
  get fury(): number {
    return Math.min(1, Math.max(0, (this.weather.waves - 1.3) / 1));
  }

  /** Seconds since breaker `i` began to sweep the road; negative while the wave still rises. */
  sweepTime(i: number, time = this.time): number {
    const c = (time / BREAKERS.period + this.breakers[i].phase) % 1;
    return c * BREAKERS.period - BREAKERS.warning;
  }

  moves(p: Projection): boolean {
    return this.floating(p.s) > 0 && !this.track.onDetour(p.index);
  }

  get news() {
    const stage = stageOf(this.weather);
    return stage === 'calm' ? null : (`sea.${stage}` as const);
  }

  noises(before: number): Noise[] {
    return this.crashes(before).map((s) => {
      const { x, z } = this.track.pointAt(s);
      return { sound: 'crash', x, z };
    });
  }

  /** Lap distances where a wave has come down on the road since `before` (race clock). */
  crashes(before: number): number[] {
    if (this.fury <= 0) return [];
    return this.breakers
      .filter((_, i) => this.sweepTime(i, before) < 0 && this.sweepTime(i) >= 0)
      .map((b) => b.s);
  }

  push(p: Projection): { x: number; z: number } | null {
    if (this.fury <= 0 || this.track.onDetour(p.index)) return null;
    for (let i = 0; i < this.breakers.length; i++) {
      const ds = Math.abs(this.track.deltaS(p.s, this.breakers[i].s));
      if (ds > BREAKERS.reach) continue;
      const t = this.sweepTime(i);
      if (t < 0 || t > BREAKERS.sweep) return null;
      const side = Math.sign(p.tz * WAVE_DIR.x - p.tx * WAVE_DIR.z);
      const a = side * BREAKERS.push * this.fury * Math.sin((Math.PI * t) / BREAKERS.sweep);
      return { x: p.tz * a, z: -p.tx * a };
    }
    return null;
  }

  /** Is the way along the water's edge flooded (the red flag is up)? */
  get flooded(): boolean {
    return this.weather.level > 0.75;
  }

  /** What the gauge at the pier's head reads (cm). */
  get gauge(): number {
    return GAUGE_ZERO + Math.round(this.weather.level * 100);
  }
}

function smooth(f: number): number {
  return f * f * (3 - 2 * f);
}
