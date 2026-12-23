import type { Track } from '../track';
import { restPose, type Breed, type Pose } from './birds';

/** Anything the birds keep an eye on (karts). */
export interface Spot {
  x: number;
  z: number;
}

/** A pigeon that does something: `step` moves it on and leaves its pose in `pose`. */
export interface Actor {
  readonly breed: Breed;
  readonly pose: Pose;
  step(dt: number, time: number, karts: readonly Spot[]): void;
}

type Rnd = () => number;

/** How near (m) a kart may come before birds sitting on the road take off. */
export const ALARM = 44;
/** …and before a bird beside the road does. */
const NERVES = 13;
/** …and before one sitting on the barrier does. */
export const JUMPY = 27;
/** Birds come back to the road only once every kart is this far away. */
const CALM = 100;

const nearest = (x: number, z: number, karts: readonly Spot[]) => {
  let d = Infinity;
  let who: Spot | null = null;
  for (const k of karts) {
    const e = Math.hypot(k.x - x, k.z - z);
    if (e < d) [d, who] = [e, k];
  }
  return { d, who };
};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The famous walk: the head stays where it is while the body moves on under it, then darts
 * forward. `phase` counts steps; returns the head's place against the body (in bird lengths).
 */
export function headBob(phase: number): number {
  const p = phase - Math.floor(phase);
  return p < 0.65 ? 0.055 - (0.11 * p) / 0.65 : -0.055 + (0.11 * (p - 0.65)) / 0.35;
}

/** Wings beating: `beat` in turns; the downstroke is quicker than the upstroke. */
const flapAt = (beat: number, size = 0.95) => {
  const a = beat * Math.PI * 2;
  return 0.18 + size * Math.sin(a + 0.35 * Math.sin(a));
};

/** A pigeon on the ground: it struts about, pecks at the grain, courts, and flees from karts. */
export class Strutter implements Actor {
  readonly pose = restPose();
  /** How often it has taken off (for the clatter of wings). */
  takeoffs = 0;
  private state: 'walk' | 'look' | 'peck' | 'court' | 'fly' | 'land' = 'look';
  private left: number;
  private age = 0;
  private goal: Spot;
  private phase: number;
  private beat: number;
  private look = 0;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private readonly speed: number;

  constructor(
    readonly breed: Breed,
    private readonly rnd: Rnd,
    readonly home: { x: number; z: number; y: number; r: number },
    private readonly may: (x: number, z: number) => boolean,
    /** Takes off when a kart is this near. */
    private readonly nerves = NERVES,
    scale = 4.1,
  ) {
    const p = this.pose;
    p.scale = scale * (0.92 + rnd() * 0.16);
    const at = this.pick();
    p.x = at.x;
    p.z = at.z;
    p.y = home.y;
    p.yaw = rnd() * Math.PI * 2;
    this.goal = at;
    this.left = rnd() * 3;
    this.phase = rnd();
    this.beat = rnd();
    this.speed = p.scale * (0.55 + rnd() * 0.25);
  }

  get airborne(): boolean {
    return this.state === 'fly' || this.state === 'land';
  }

  /** Somewhere to stand near home. */
  private pick(): Spot {
    const { x, z, r } = this.home;
    for (let k = 0; k < 24; k++) {
      const a = this.rnd() * Math.PI * 2;
      const d = Math.sqrt(this.rnd()) * r;
      const at = { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
      if (this.may(at.x, at.z)) return at;
    }
    return { x, z };
  }

  step(dt: number, _time: number, karts: readonly Spot[]): void {
    const { d, who } = nearest(this.pose.x, this.pose.z, karts);
    if (who && d < this.nerves && (this.state === 'land' || !this.airborne)) this.flee(who);
    if (this.airborne) this.fly(dt, karts);
    else this.ground(dt);
  }

  private flee(from: Spot): void {
    const p = this.pose;
    const a = Math.atan2(p.x - from.x, p.z - from.z) + (this.rnd() - 0.5) * 1.6;
    const v = 5 + this.rnd() * 5;
    this.vx = Math.sin(a) * v;
    this.vz = Math.cos(a) * v;
    this.vy = 11 + this.rnd() * 3;
    if (this.state !== 'land') this.takeoffs++;
    this.state = 'fly';
    this.age = 0;
    this.left = 5 + this.rnd() * 5;
  }

  private fly(dt: number, karts: readonly Spot[]): void {
    const p = this.pose;
    const { home } = this;
    this.age += dt;
    this.left -= dt;
    this.beat += dt * (this.age < 1.2 ? 9 : 5.5);
    let to: [number, number, number];
    let speed = 15;
    if (this.state === 'fly') {
      // Up, then round and round over home.
      const a = this.phase * 6.3 + this.age * 0.55;
      const r = 24 + this.phase * 16;
      to = [home.x + Math.cos(a) * r, home.y + 17 + this.phase * 12, home.z + Math.sin(a) * r];
      const quiet = this.nerves === ALARM ? CALM : this.nerves * 2;
      if (this.left < 0 && nearest(home.x, home.z, karts).d > quiet) {
        this.state = 'land';
        this.goal = this.pick();
      }
    } else {
      to = [this.goal.x, home.y, this.goal.z];
      const far = Math.hypot(to[0] - p.x, to[1] - p.y, to[2] - p.z);
      speed = Math.min(13, 1.5 + far * 1.1);
      if (far < 0.5) {
        [p.x, p.y, p.z] = to;
        this.state = 'look';
        this.left = 0.5 + this.rnd();
        p.flap = null;
        p.pitch = p.roll = 0;
        return;
      }
    }
    if (this.age > 0.9) {
      const dx = to[0] - p.x;
      const dy = to[1] - p.y;
      const dz = to[2] - p.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      const k = 1 - Math.exp(-dt * (this.state === 'land' ? 4 : 1.8));
      this.vx += ((dx / l) * speed - this.vx) * k;
      this.vy += ((dy / l) * speed - this.vy) * k;
      this.vz += ((dz / l) * speed - this.vz) * k;
    }
    p.x += this.vx * dt;
    p.y = Math.max(home.y, p.y + this.vy * dt);
    p.z += this.vz * dt;
    const yaw = Math.atan2(this.vx, this.vz);
    const turn = wrap(yaw - p.yaw);
    p.yaw += turn * Math.min(1, dt * 7);
    p.roll = -Math.max(-0.7, Math.min(0.7, turn * 1.6));
    const flat = Math.hypot(this.vx, this.vz);
    // Rearing up to land, wings braking.
    p.pitch = this.state === 'land' && speed < 9 ? -0.7 : -0.6 * Math.atan2(this.vy, flat + 4);
    p.flap = flapAt(this.beat, this.age < 1.2 ? 1.15 : 0.85);
    p.headZ = 0.02;
    p.headPitch = 0.5;
    p.headYaw = 0;
  }

  private ground(dt: number): void {
    const p = this.pose;
    this.left -= dt;
    this.age += dt;
    p.flap = null;
    p.roll = 0;
    p.y = this.home.y;
    if (this.state === 'walk') {
      const dx = this.goal.x - p.x;
      const dz = this.goal.z - p.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.6 || this.left < 0) this.next();
      else {
        const turn = wrap(Math.atan2(dx, dz) - p.yaw);
        p.yaw += Math.max(-3 * dt, Math.min(3 * dt, turn));
        const go = Math.abs(turn) < 1 ? this.speed * dt : 0;
        const nx = p.x + Math.sin(p.yaw) * go;
        const nz = p.z + Math.cos(p.yaw) * go;
        if (this.may(nx, nz) || !this.may(p.x, p.z)) [p.x, p.z] = [nx, nz];
        else this.next();
        this.phase += go / (0.33 * p.scale);
        p.headZ = headBob(this.phase);
        p.stride = 0.55 * Math.sin(this.phase * Math.PI);
        p.headPitch = p.headYaw = p.pitch = 0;
      }
    } else {
      p.stride *= Math.exp(-dt * 10);
      if (this.state === 'peck') {
        // Three quick stabs at the ground, then a look round.
        const beat = this.age * 1.7;
        const stab = Math.max(0, Math.sin(beat * Math.PI * 2)) ** 0.6;
        const down = Math.min(1, this.age * 4) * (0.6 + 0.4 * stab);
        p.pitch = 0.62 * down;
        p.headPitch = 1.5 * down;
        p.headZ = 0.04 * stab;
        p.headYaw = 0;
      } else if (this.state === 'court') {
        // A cock's dance: bowing, turning on the spot, cooing.
        p.yaw += dt * 2.6;
        const bow = 0.5 + 0.5 * Math.sin(this.age * 7);
        p.pitch = 0.28 * bow;
        p.headPitch = 0.5 * bow;
        p.headZ = 0.03;
        p.stride = 0.3 * Math.sin(this.age * 12);
      } else {
        // Looking about, in the jerks that birds do.
        if (this.rnd() < dt * 1.6) this.look = (this.rnd() - 0.5) * 2.4;
        p.headYaw += (this.look - p.headYaw) * Math.min(1, dt * 22);
        p.pitch *= Math.exp(-dt * 8);
        p.headPitch *= Math.exp(-dt * 8);
        p.headZ *= Math.exp(-dt * 8);
      }
      if (this.left < 0) this.next();
    }
  }

  private next(): void {
    const r = this.rnd();
    this.age = 0;
    if (r < 0.42) {
      this.state = 'walk';
      this.goal = this.pick();
      this.left = 9;
    } else if (r < 0.74) {
      this.state = 'peck';
      this.left = 1.2 + this.rnd() * 2.4;
    } else if (r < 0.92 || this.breed === 'squab') {
      this.state = 'look';
      this.left = 0.8 + this.rnd() * 2;
    } else {
      this.state = 'court';
      this.left = 2.5 + this.rnd() * 2.5;
    }
  }
}

/** A bird sitting somewhere high: it looks about, and now and then calls, bowing at each note. */
export class Percher implements Actor {
  readonly pose = restPose();
  private look = 0;
  private call = 0;

  constructor(
    readonly breed: Breed,
    private readonly rnd: Rnd,
    at: { x: number; y: number; z: number; yaw: number },
    scale = 3.4,
    /** Chicks beg all the time; a brooding mother keeps still. */
    private readonly mood: 'calm' | 'begging' | 'brooding' = 'calm',
  ) {
    Object.assign(this.pose, at, { scale });
    this.call = rnd() * 12;
  }

  step(dt: number, time: number): void {
    const p = this.pose;
    if (this.rnd() < dt * (this.mood === 'brooding' ? 0.5 : 1.3))
      this.look = (this.rnd() - 0.5) * (this.mood === 'brooding' ? 1.4 : 2.6);
    p.headYaw += (this.look - p.headYaw) * Math.min(1, dt * 18);
    if (this.mood === 'begging') {
      p.headPitch = -0.6 + 0.25 * Math.sin(time * 9 + this.look);
      p.headZ = 0.03 * Math.sin(time * 13);
      return;
    }
    this.call -= dt;
    if (this.call < 0 && this.mood === 'calm') this.call = 9 + this.rnd() * 14;
    // Coo-COOO-coo: three nods, the middle one long.
    const t = 2.1 - this.call;
    const nod = (from: number, len: number) =>
      t > from && t < from + len ? Math.sin(((t - from) / len) * Math.PI) : 0;
    const coo = this.call < 2.1 ? nod(0, 0.4) + nod(0.5, 0.8) + nod(1.45, 0.4) : 0;
    p.headPitch = 0.45 * coo;
    p.headZ = -0.02 * coo;
  }
}

/** One of a flock wheeling over the square, or of a team of tumblers turning somersaults. */
export class Flyer implements Actor {
  readonly pose = restPose();
  private readonly off: [number, number, number];
  private readonly tempo: number;

  constructor(
    readonly breed: Breed,
    rnd: Rnd,
    private readonly ring: { x: number; z: number; y: number; r: number; speed: number },
    private readonly lead: number,
    spread = 9,
    private readonly tumbles = false,
    scale = 3.2,
  ) {
    this.off = [(rnd() - 0.5) * spread, (rnd() - 0.5) * spread * 0.6, (rnd() - 0.5) * spread];
    this.tempo = 4.6 + rnd() * 1.2;
    this.pose.scale = scale;
  }

  step(_dt: number, time: number): void {
    const p = this.pose;
    const { ring, lead, off } = this;
    // An ellipse that slowly turns and sways, so that the flock never flies the same round.
    const a = (time * ring.speed) / ring.r + lead;
    const drift = time * 0.05;
    const at = (b: number): [number, number, number] => {
      const x = Math.cos(b) * ring.r;
      const z = Math.sin(b) * ring.r * 0.7;
      return [
        ring.x + x * Math.cos(drift) - z * Math.sin(drift),
        ring.y + Math.sin(b * 2 + drift * 3) * 5,
        ring.z + x * Math.sin(drift) + z * Math.cos(drift),
      ];
    };
    const [x, y, z] = at(a);
    const [x2, y2, z2] = at(a + 0.03);
    const sway = Math.sin(time * 0.7 + lead * 9);
    p.x = x + off[0] + sway;
    p.y = y + off[1] + Math.sin(time * 1.1 + off[0]) * 0.8;
    p.z = z + off[2];
    p.yaw = Math.atan2(x2 - x, z2 - z);
    p.pitch = -Math.atan2(y2 - y, Math.hypot(x2 - x, z2 - z));
    // Leaning into the turn (towards +angle, which is the bird's right).
    p.roll = 0.35;
    p.headPitch = 0.5;
    // Bursts of beats, then a glide with the wings held up in a V.
    const glide = Math.sin(time * 0.6 + lead * 3) > 0.55;
    p.flap = glide ? 0.45 : flapAt(time * this.tempo + lead * 5, 0.85);
    if (this.tumbles) {
      const cycle = (time + lead * 2.3) % 4.2;
      if (cycle < 0.8) {
        // Over backwards, once round, losing a little height.
        p.pitch -= (cycle / 0.8) * Math.PI * 2;
        p.y -= Math.sin((cycle / 0.8) * Math.PI) * 2.5;
        p.flap = 1.2;
      }
    }
  }
}

/** A homing pigeon: it flies the lap itself, low above the road, and knows the way. */
export class Courier implements Actor {
  readonly pose = restPose();

  constructor(
    readonly breed: Breed,
    private readonly t: Track,
    private readonly start: number,
    private readonly speed = 21,
    private readonly height = 11,
    /** Metres to the left of the road's middle. */
    private readonly aside = 0,
  ) {
    this.pose.scale = 3.6;
  }

  /** The one in the middle carries the letter. */
  get post(): boolean {
    return this.aside === 0;
  }

  step(_dt: number, time: number): void {
    const p = this.pose;
    const s = this.start * this.t.length + time * this.speed;
    // Cutting the corners: the middle of the road ahead and behind.
    const a = this.t.pointAt(s - 14);
    const b = this.t.pointAt(s + 14);
    p.yaw = Math.atan2(b.x - a.x, b.z - a.z);
    p.x = (a.x + b.x) / 2;
    p.z = (a.z + b.z) / 2;
    p.y = (a.y + b.y) / 2 + this.height + Math.sin(time * 0.8 + this.start * 9);
    // Over the start line's banner and whoever is sitting on it.
    const line = this.t.deltaS(s, 0);
    p.y += 5 * Math.exp(-((line / 26) ** 2));
    const side = 1 + 0.15 * Math.sin(time * 0.5 + this.start * 20);
    p.x += Math.cos(p.yaw) * this.aside * side;
    p.z -= Math.sin(p.yaw) * this.aside * side;
    p.roll = -0.8 * wrap(b.yaw - a.yaw);
    p.pitch = -Math.atan2(b.y - a.y, 28);
    p.headPitch = 0.5;
    p.flap = flapAt(time * 5.2 + this.start * 7, 0.9);
  }
}
