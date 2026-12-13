import type { ItemKind } from './items';
import type { Difficulty } from '../settings';
import type { Track } from '../tracks/track';
import { mulberry32 } from '../util/rng';
import {
  createKart,
  driftTier,
  forwardSpeed,
  KART,
  sameLevel,
  type KartInput,
  type KartState,
} from './kart-physics';

/** Per-difficulty skill. */
export interface AiSkill {
  /** Fraction of the kart's top speed the bot aims for on straights. */
  topSpeed: number;
  /** Cornering "grip" for the speed plan (m/s²): higher = faster through corners. */
  cornerAccel: number;
  /** How far toward the ideal racing line the bot drives (0 = centre line, 1 = full line). */
  lineAccuracy: number;
  /** Steering noise amplitude. */
  wobble: number;
  /** Whether it drifts, and up to which mini-turbo tier it holds a drift. */
  driftTier: 0 | 1 | 2;
  /** Seconds before reacting to items/obstacles (used by power-ups). */
  reaction: number;
}

export const AI_SKILL: Record<Difficulty, AiSkill> = {
  easy: {
    topSpeed: 0.84,
    cornerAccel: 11,
    lineAccuracy: 0.35,
    wobble: 0.12,
    driftTier: 0,
    reaction: 1.2,
  },
  normal: {
    topSpeed: 0.93,
    cornerAccel: 16,
    lineAccuracy: 0.75,
    wobble: 0.06,
    driftTier: 1,
    reaction: 0.6,
  },
  hard: {
    topSpeed: 1.0,
    cornerAccel: 22,
    lineAccuracy: 1,
    wobble: 0.02,
    driftTier: 2,
    reaction: 0.25,
  },
};

const BRAKE_ACCEL = 22;

/** Precomputed racing line and curvature for a track (shared by all bots). */
export class RacingLine {
  /** Lateral offset of the racing line at each sample (+ = left). */
  readonly offset: Float64Array;
  /** Signed curvature (1/m, + = left turn) at each sample. */
  readonly curvature: Float64Array;
  private readonly speedCache = new Map<number, Float64Array>();

  constructor(readonly track: Track) {
    const n = track.n;
    const ds = track.length / n;
    const heading = (i: number) => Math.atan2(track.tx[(i + n) % n], track.tz[(i + n) % n]);
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let d = heading(i + 3) - heading(i - 3);
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      raw[i] = d / (6 * ds);
    }
    this.curvature = smooth(raw, 4);
    // Hug the inside of corners: offset grows with curvature, then smoothed so the line
    // flows outside → apex → outside.
    const limit = track.halfWidth - 1.8;
    const target = new Float64Array(n);
    for (let i = 0; i < n; i++)
      target[i] = Math.max(-1, Math.min(1, this.curvature[i] * 30)) * limit;
    this.offset = smooth(target, 22);
    for (let i = 0; i < n; i++)
      this.offset[i] = Math.max(-limit, Math.min(limit, this.offset[i] * 1.3));
  }

  index(s: number): number {
    return Math.floor((this.track.wrapS(s) / this.track.length) * this.track.n) % this.track.n;
  }

  /** Target speed at each sample for a given cornering accel (with braking zones before corners). */
  speedProfile(cornerAccel: number, top: number): Float64Array {
    const key = cornerAccel * 1000 + top;
    const cached = this.speedCache.get(key);
    if (cached) return cached;
    const n = this.track.n;
    const ds = this.track.length / n;
    const v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const k = Math.abs(this.curvature[i]);
      v[i] = Math.min(top, k > 1e-4 ? Math.sqrt(cornerAccel / k) : top);
    }
    // Backward passes: you must be able to brake down to each corner's speed in time.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = n - 1; i >= 0; i--) {
        const next = v[(i + 1) % n];
        v[i] = Math.min(v[i], Math.sqrt(next * next + 2 * BRAKE_ACCEL * ds));
      }
    }
    this.speedCache.set(key, v);
    return v;
  }
}

function smooth(a: Float64Array, radius: number): Float64Array {
  const n = a.length;
  const out = new Float64Array(n);
  let sum = 0;
  for (let k = -radius; k <= radius; k++) sum += a[(k + n) % n];
  for (let i = 0; i < n; i++) {
    out[i] = sum / (2 * radius + 1);
    sum += a[(i + radius + 1) % n] - a[(i - radius + n) % n];
  }
  return out;
}

const lines = new WeakMap<Track, RacingLine>();
export function racingLineFor(track: Track): RacingLine {
  let l = lines.get(track);
  if (!l) lines.set(track, (l = new RacingLine(track)));
  return l;
}

/** What the AI knows about the race around it. */
export interface AiContext {
  karts: readonly KartState[];
  /** Held power-up (null if none); `ready` once the roulette has stopped. */
  item?: { kind: ItemKind; ready: boolean } | null;
  /** Race-distance gaps to the nearest racer ahead / behind (metres), if any. */
  gapAhead?: number | null;
  gapBehind?: number | null;
  /** Things to steer around, e.g. oil slicks. */
  hazards?: readonly { x: number; z: number }[];
}

/**
 * Computer driver: follows the racing line with a speed plan, drifts through tight corners,
 * steers around karts ahead and recovers when stuck.
 */
export class AiDriver {
  readonly skill: AiSkill;
  private readonly line: RacingLine;
  private readonly speeds: Float64Array;
  private readonly rnd: () => number;
  /** Personal lateral preference (m) so bots don't drive in a single file. */
  private readonly bias: number;
  private readonly phase: number;
  private time = 0;
  private stuckFor = 0;
  private reverseFor = 0;
  private avoid = 0;
  private avoidD = 0;
  /** Seconds the current item has been ready. */
  private itemHeld = 0;
  private itemPressed = false;

  constructor(
    private readonly track: Track,
    difficulty: Difficulty,
    seed = 1,
  ) {
    this.skill = AI_SKILL[difficulty];
    this.line = racingLineFor(track);
    this.speeds = this.line.speedProfile(
      this.skill.cornerAccel,
      KART.maxSpeed * this.skill.topSpeed,
    );
    this.rnd = mulberry32(seed);
    this.bias = (this.rnd() - 0.5) * 2.4;
    this.phase = this.rnd() * Math.PI * 2;
  }

  drive(k: KartState, dt: number, ctx: AiContext = { karts: [] }): KartInput {
    this.time += dt;
    const speed = forwardSpeed(k);
    const t = this.track;

    // --- Stuck recovery: back off, then respawn on the line if still stuck. ---
    this.stuckFor = Math.abs(speed) < 1.5 ? this.stuckFor + dt : 0;
    if (this.stuckFor > 6) {
      respawn(k, t);
      this.stuckFor = 0;
      return { throttle: 0, brake: 0, steer: 0, drift: false, item: false };
    }
    if (this.stuckFor > 1.2 && this.reverseFor <= 0) this.reverseFor = 1.0;
    if (this.reverseFor > 0) {
      this.reverseFor -= dt;
      const steerAway = -Math.sign(k.d) || 1;
      // Reversing: steering is mirrored, so steer toward the wall to point the nose back in.
      return { throttle: 0, brake: 1, steer: -steerAway, drift: false, item: false };
    }

    // --- Target point on the racing line (with personal bias, wobble and avoidance). ---
    const lookahead = 7 + Math.max(0, speed) * 0.45;
    const tgtS = k.s + lookahead;
    const li = this.line.index(tgtS);
    const accuracy = this.skill.lineAccuracy;
    let offset = this.line.offset[li] * accuracy + this.bias * (1 - accuracy * 0.5);
    offset += Math.sin(this.time * 0.7 + this.phase) * this.skill.wobble * 6;
    const av = this.updateAvoidance(k, ctx, dt);
    offset += (av.d - offset) * av.w;
    const lim = t.halfWidth - 1.2;
    offset = Math.max(-lim, Math.min(lim, offset));
    const p = t.pointAt(tgtS, offset);
    const want = Math.atan2(p.x - k.x, p.z - k.z);
    let diff = want - k.yaw;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    let steer = Math.max(-1, Math.min(1, diff * 2.8));

    // --- Speed plan: look a little ahead so braking starts early enough. ---
    const i0 = this.line.index(k.s);
    let target = Infinity;
    for (let a = 0; a <= 8; a += 2) target = Math.min(target, this.speeds[(i0 + a) % t.n]);
    let throttle = 1;
    let brake = 0;
    if (speed > target + 1.5) {
      throttle = 0;
      brake = Math.min(1, (speed - target) / 6);
    } else if (speed > target) {
      throttle = 0.2;
    }
    if (Math.abs(diff) > 0.9) throttle = Math.min(throttle, 0.4);

    // --- Drifting through tight corners (Normal/Hard). ---
    let drift = false;
    if (this.skill.driftTier > 0) {
      const ahead = this.line.curvature[(i0 + 12) % t.n];
      const radius = 1 / Math.max(1e-4, Math.abs(ahead));
      const dir = Math.sign(ahead);
      if (k.drifting) {
        const tier = driftTier(k.driftCharge);
        drift = radius < 90 && dir === k.driftDir && Math.abs(diff) < 1.2;
        // Cash in the mini-turbo once the target tier is reached and the corner opens up.
        // Normal cashes in at blue (tier 1); Hard holds for orange unless the corner ends first.
        if (tier >= this.skill.driftTier || (tier >= 1 && radius > 45)) drift = false;
        // While drifting, steering controls how tight the arc is.
        if (drift) steer = Math.max(-1, Math.min(1, diff * 4));
      } else if (radius < 55 && speed > 15 && Math.sign(steer) === dir && Math.abs(steer) > 0.25) {
        // Press (edge) to start: physics only starts a drift on a fresh press.
        drift = !k.driftHeld;
      }
    }

    return { throttle, brake, steer, drift, item: this.useItem(k, ctx, dt) };
  }

  /** Decide whether to fire the held power-up this step (returns a one-step press). */
  private useItem(k: KartState, ctx: AiContext, dt: number): boolean {
    if (this.itemPressed) {
      this.itemPressed = false;
      return false;
    }
    if (!ctx.item?.ready) {
      this.itemHeld = 0;
      return false;
    }
    this.itemHeld += dt;
    if (this.itemHeld < this.skill.reaction) return false;
    let use = false;
    switch (ctx.item.kind) {
      case 'turbo': {
        // On a straight-ish stretch ahead.
        const i0 = this.line.index(k.s);
        let maxK = 0;
        for (let a = 0; a < 40; a += 4)
          maxK = Math.max(maxK, Math.abs(this.line.curvature[(i0 + a) % this.track.n]));
        use = k.boost <= 0 && maxK < 1 / 80;
        break;
      }
      case 'oil':
        use = (ctx.gapBehind != null && ctx.gapBehind < 25) || this.itemHeld > 8;
        break;
      case 'puck':
        use = (ctx.gapAhead != null && ctx.gapAhead < 120) || this.itemHeld > 10;
        break;
    }
    if (use) this.itemPressed = true;
    return use;
  }

  /**
   * Lateral target to get past a kart in our path: returns a blend weight (0..1, smoothed) and
   * the lateral position (track offset) to aim for while passing.
   */
  private updateAvoidance(k: KartState, ctx: AiContext, dt: number): { w: number; d: number } {
    const fx = Math.sin(k.yaw);
    const fz = Math.cos(k.yaw);
    const range = 10 + Math.max(0, forwardSpeed(k)) * 1.3;
    let best = Infinity;
    for (const o of ctx.karts) {
      if (o === k || !sameLevel(o.y, k.y)) continue;
      const dx = o.x - k.x;
      const dz = o.z - k.z;
      const ahead = dx * fx + dz * fz;
      const side = dx * fz - dz * fx;
      // Only karts in our path that we're catching up with.
      const closing = forwardSpeed(k) - (o.vx * fx + o.vz * fz);
      if (ahead > 0 && ahead < range && Math.abs(side) < 2.6 && closing > 1 && ahead < best) {
        best = ahead;
        // Pass on the side with more room.
        const lim = this.track.halfWidth - 1.3;
        const left = o.d + 3.2;
        const right = o.d - 3.2;
        this.avoidD = left <= lim && (o.d <= 0 || right < -lim) ? left : right;
      }
    }
    for (const h of ctx.hazards ?? []) {
      const dx = h.x - k.x;
      const dz = h.z - k.z;
      const ahead = dx * fx + dz * fz;
      const side = dx * fz - dz * fx;
      if (
        ahead > 0 &&
        ahead < range &&
        Math.abs(side) < 2.4 &&
        forwardSpeed(k) > 2 &&
        ahead < best
      ) {
        best = ahead;
        const hd = this.track.project(h.x, k.y, h.z, k.hint).d;
        const lim = this.track.halfWidth - 1.3;
        const left = hd + 3;
        const right = hd - 3;
        this.avoidD = left <= lim && (hd <= 0 || right < -lim) ? left : right;
      }
    }
    const want = best < Infinity ? 1 : 0;
    this.avoid += (want - this.avoid) * Math.min(1, dt * (want ? 6 : 1.5));
    return { w: this.avoid, d: this.avoidD };
  }
}

/** Put a kart back on the road at its current lap position, facing forward. */
export function respawn(k: KartState, track: Track): void {
  const p = track.pointAt(k.s, 0);
  const fresh = createKart(track, p.x, p.z, p.yaw, p.y);
  Object.assign(k, fresh);
}
