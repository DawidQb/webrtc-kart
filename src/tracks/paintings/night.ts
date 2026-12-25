import type { Noise, Projection, Track, World } from '../track';
import { roomAt, roomsOf, type Room } from './rooms';

/** What takes part in the race in the museum: the swell, the scream, and midnight. */

/** The swell on Hokusai's sea: the road rises and falls with it (m, rad/m, rad/s). */
export const SWELL = {
  calm: 0.5,
  midnight: 0.95,
  /** Two waves: how high, wave vector (x, z), pace. */
  waves: [
    [1, 0.115, -0.06, 1.25],
    [0.35, -0.05, -0.19, 1.9],
  ],
  /** It fades out over this many metres before the frames. */
  fade: 38,
} as const;

/** How high the swell stands at (x, z), for an amplitude of 1. */
export function swell(x: number, z: number, time: number): number {
  let y = 0;
  for (const [a, kx, kz, w] of SWELL.waves) y += a * Math.sin(kx * x + kz * z - w * time);
  return y;
}

/** How much of the swell reaches `into` metres into the wave's picture. */
export function swellWeight(room: Room, into: number): number {
  const f = Math.min(1, Math.max(0, Math.min(into, room.length - into) / SWELL.fade));
  return f * f * (3 - 2 * f);
}

/** The scream runs outward from the figure on the bridge, and shoves karts aside. */
export const SCREAM = {
  /** Metres into the picture, and to the left of the road's middle. */
  into: 98,
  d: 10.4,
  period: 5.5,
  /** How fast it spreads (m/s), and how far. */
  speed: 34,
  reach: 60,
  /** Half the width of the wave front (m). */
  front: 4.5,
  /** Sideways push (m/s²): before midnight, and after. */
  push: 26,
  midnight: 44,
} as const;

/** The clock strikes twelve, one stroke every so many seconds. */
export const TOLL = { count: 12, gap: 0.9 } as const;
/** How long the pictures take to change once it is midnight (s). */
export const CHANGE = 5;

export class Night implements World {
  time = 0;
  /** Race clock at midnight (null: not yet). */
  struck: number | null = null;
  /** How far the first of the people is, in laps. */
  human = 0;
  private readonly rooms: Room[];
  private readonly figure: { x: number; z: number };
  private passed: { x: number; z: number }[] = [];

  constructor(
    private readonly track: Track,
    readonly laps = track.def.laps ?? 1,
  ) {
    this.rooms = roomsOf(track);
    const bridge = this.rooms.find((r) => r.id === 'scream')!;
    this.figure = track.pointAt(bridge.from + SCREAM.into, SCREAM.d);
  }

  reset(): void {
    this.time = this.human = 0;
    this.struck = null;
    this.passed = [];
  }

  advance(time: number, leader: number, human = leader): void {
    this.time = time;
    const before = this.human;
    this.human = Math.max(before, human * this.laps);
    // At the start of the last lap; in a race of one lap, half way.
    if (this.struck === null && this.human >= Math.max(0.5, this.laps - 1)) this.struck = time;
    this.passed = this.rooms
      .filter(({ from }) => {
        const f = from / this.track.length;
        return Math.floor(this.human - f) > Math.floor(before - f);
      })
      .map(({ from }) => this.track.pointAt(from));
  }

  /** Seconds since midnight (negative: before it). */
  since(time = this.time): number {
    return this.struck === null ? -1 : time - this.struck;
  }

  /** How far the pictures have got mixed up (0..1). */
  mixed(time = this.time): number {
    return Math.min(1, Math.max(0, this.since(time) / CHANGE));
  }

  /** What the clocks in the museum show, in minutes before (negative) or after midnight. */
  minutes(time = this.time): number {
    const s = this.since(time);
    if (s >= 0) return s / 60;
    return -12 * (1 - this.human / Math.max(0.5, this.laps - 1)) - 0.05;
  }

  swellHeight(time = this.time): number {
    return SWELL.calm + (SWELL.midnight - SWELL.calm) * this.mixed(time);
  }

  lift(p: Projection): number {
    const { room, into } = roomAt(this.track, p.s);
    if (room.id !== 'wave') return 0;
    const at = this.track.pointAt(p.s, p.d);
    return swellWeight(room, into) * this.swellHeight() * swell(at.x, at.z, this.time);
  }

  moves(p: Projection): boolean {
    return roomAt(this.track, p.s).room.id === 'wave';
  }

  depth(): number {
    return 0;
  }

  /** How far the scream has got (m; at least `SCREAM.reach`: all is quiet). */
  ring(time = this.time): number {
    return time < 0 ? SCREAM.reach : (time % SCREAM.period) * SCREAM.speed;
  }

  push(p: Projection): { x: number; z: number } | null {
    const r = this.ring();
    if (r >= SCREAM.reach || roomAt(this.track, p.s).room.id !== 'scream') return null;
    const at = this.track.pointAt(p.s, p.d);
    const [dx, dz] = [at.x - this.figure.x, at.z - this.figure.z];
    const off = Math.abs(Math.hypot(dx, dz) - r) / SCREAM.front;
    if (off >= 1) return null;
    const far = 1 - r / SCREAM.reach;
    const a = -(this.struck === null ? SCREAM.push : SCREAM.midnight) * far * (1 - off * off);
    // Away from the figure, who stands on the left.
    return { x: p.tz * a, z: -p.tx * a };
  }

  get news() {
    const s = this.since();
    return s >= 0 && s < 5 ? ('museum.midnight' as const) : null;
  }

  noises(before: number): Noise[] {
    const { time } = this;
    const now = (at: number) => at > before && at <= time;
    const out: Noise[] = this.passed.map(({ x, z }) => ({ sound: 'gate', x, z }));
    if (this.struck !== null) {
      // The tower clock is heard everywhere: it strikes where the first of the people is.
      const { x, z } = this.track.pointAt((this.human % 1) * this.track.length);
      for (let i = 0; i < TOLL.count; i++)
        if (now(this.struck + i * TOLL.gap) || (i === 0 && this.struck === time))
          out.push({ sound: 'toll', x, z });
    }
    if (time > 0 && now(Math.floor(time / SCREAM.period) * SCREAM.period))
      out.push({ sound: 'scream', ...{ x: this.figure.x, z: this.figure.z } });
    return out;
  }
}
