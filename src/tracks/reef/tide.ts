import type { Noise, Projection, Track, World } from '../track';
import { smooth, zone, zoneAt, type Zone } from './zones';

/**
 * The schools of clownfish that swim round the lap, the way the karts go but slower: whoever
 * drives through one is carried along as by a boost pad. Twice as many on the last lap.
 */
export const SCHOOL = {
  count: 3,
  spawning: 6,
  /** m/s along the road. */
  speed: 9,
  /** How far they weave to either side (m), and how fast (rad/s). */
  weave: 3.6,
  sway: 0.42,
  /** Half its length along the road and half its width where it carries a kart along (m). */
  reach: 5,
  half: 2.5,
} as const;

/** The whale's back rises and falls as it swims. */
export const WHALE = {
  /** m. */
  height: 0.75,
  /** Waves from its tail to its head, and seconds for one. */
  waves: 0.8,
  period: 6.5,
  /** It sings every so many seconds. */
  song: 13,
} as const;

/** The great column of bubbles in the Blue Hole breaks loose every so many seconds. */
export const BUBBLES = 9;

/** How long nightfall takes on the last lap (s). */
export const NIGHTFALL = 7;

export interface School {
  s: number;
  d: number;
}

/** How high the whale's back is above where it lies on average, `u` (0..1) from tail to head. */
export function backAt(u: number, time: number): number {
  // Tail and head stay by the rocks, so that there is no step.
  const free = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 1.5;
  return (
    WHALE.height *
    free *
    Math.sin(Math.PI * 2 * (WHALE.waves * u + Math.max(0, time) / WHALE.period))
  );
}

/** The sea during a race: schools of fish, a whale, and on the last lap the spawning. */
export class Tide implements World {
  time = 0;
  /** Race clock when the corals began to spawn (null: not yet). */
  since: number | null = null;
  /** How far the first of the people is, in laps. */
  human = 0;
  private readonly whale: Zone;

  constructor(
    private readonly track: Track,
    readonly laps = track.def.laps ?? 1,
  ) {
    this.whale = zone(track, 'whale');
  }

  reset(): void {
    this.time = this.human = 0;
    this.since = null;
  }

  advance(time: number, leader: number, human = leader): void {
    this.time = time;
    this.human = Math.max(this.human, human * this.laps);
    // At the start of the last lap; in a race of one lap, half way.
    if (this.since === null && this.human >= Math.max(0.5, this.laps - 1)) this.since = time;
  }

  /** How far night has fallen (0..1). */
  night(time = this.time): number {
    return this.since === null ? 0 : smooth(0, NIGHTFALL, time - this.since);
  }

  /** Where the schools are. */
  schools(time = this.time): School[] {
    const n = this.since === null ? SCHOOL.count : SCHOOL.spawning;
    const t = Math.max(0, time);
    return Array.from({ length: n }, (_, i) => {
      // The late ones join half way between the others.
      const f = i < SCHOOL.count ? i + 0.45 : i - SCHOOL.count + 0.95;
      return {
        s: this.track.wrapS((f / SCHOOL.count) * this.track.length + SCHOOL.speed * t),
        d: SCHOOL.weave * Math.sin(SCHOOL.sway * t + f * 2.4),
      };
    });
  }

  boosts(p: Projection): boolean {
    return this.schools().some(
      ({ s, d }) =>
        Math.abs(this.track.deltaS(p.s, s)) < SCHOOL.reach && Math.abs(p.d - d) < SCHOOL.half,
    );
  }

  lift(p: Projection): number {
    const { from, to, length } = this.whale;
    return p.s <= from || p.s >= to ? 0 : backAt((p.s - from) / length, this.time);
  }

  moves(p: Projection): boolean {
    return zoneAt(this.track, p.s).zone.id === 'whale';
  }

  depth(): number {
    return 0;
  }

  push(): null {
    return null;
  }

  get news() {
    const s = this.since === null ? -1 : this.time - this.since;
    return s >= 0 && s < 5 ? ('reef.spawning' as const) : null;
  }

  noises(before: number): Noise[] {
    const { time, track } = this;
    if (time <= 0) return [];
    const every = (gap: number) => Math.floor(time / gap) > Math.floor(Math.max(0, before) / gap);
    const at = (s: number) => {
      const { x, z } = track.pointAt(s);
      return { x, z };
    };
    const out: Noise[] = [];
    if (every(WHALE.song))
      out.push({ sound: 'whale', ...at(this.whale.from + this.whale.length * 0.8) });
    const hole = zone(track, 'hole');
    if (every(BUBBLES)) out.push({ sound: 'bubbles', ...at(hole.from + hole.length / 2) });
    // Heard wherever the first of the people is.
    if (this.since === time)
      out.push({ sound: 'spawning', ...at((this.human % 1) * track.length) });
    return out;
  }
}
