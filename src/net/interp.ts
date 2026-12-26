import type { NetKart } from './protocol';

/** Remote karts are shown this far in the past, so there's usually a snapshot on each side. */
export const INTERP_DELAY = 0.1;
/** At most this much extrapolation past the newest snapshot (then the kart waits). */
export const MAX_EXTRAPOLATION = 0.25;
const KEEP = 1.0;
/** Snapshots further apart (m) than the kart could have driven: it was put somewhere else. */
const JUMP = 4;
/** Clock offset is the minimum over this many recent samples (the least-delayed packets). */
const OFFSET_WINDOW = 90;

interface Snap {
  time: number;
  kart: NetKart;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

/**
 * Maps the sender's clock to ours. A packet sent at sender time `t` arrives at our time
 * `t + offset + latency`; the smallest observed difference is the best offset estimate.
 */
export class ClockSync {
  private samples: number[] = [];
  offset: number | null = null;

  /** A packet stamped `senderTime` arrived when our clock read `localTime`. */
  observe(senderTime: number, localTime: number): void {
    this.samples.push(localTime - senderTime);
    if (this.samples.length > OFFSET_WINDOW) this.samples.shift();
    this.offset = Math.min(...this.samples);
  }

  /** Our time → sender time. */
  toSender(localTime: number): number {
    return localTime - (this.offset ?? 0);
  }
}

/** Recent snapshots of one remote kart, sampled with interpolation / light extrapolation. */
export class SnapshotBuffer {
  private snaps: Snap[] = [];

  push(time: number, kart: NetKart): void {
    const s = this.snaps;
    // Unordered channel: insert in time order, ignore duplicates.
    let i = s.length;
    while (i > 0 && s[i - 1].time > time) i--;
    if (i > 0 && s[i - 1].time === time) return;
    s.splice(i, 0, { time, kart });
    const newest = s[s.length - 1].time;
    while (s.length > 2 && s[0].time < newest - KEEP) s.shift();
  }

  get size(): number {
    return this.snaps.length;
  }

  /** Kart state at sender time `t` (null before any snapshot). */
  sample(t: number): NetKart | null {
    const s = this.snaps;
    if (!s.length) return null;
    if (t <= s[0].time) return s[0].kart;
    const last = s[s.length - 1];
    if (t >= last.time) {
      // Extrapolate briefly with the last known velocity.
      const dt = Math.min(t - last.time, MAX_EXTRAPOLATION);
      const k = last.kart;
      return { ...k, x: k.x + k.vx * dt, y: k.y + k.vy * dt, z: k.z + k.vz * dt };
    }
    let i = 1;
    while (s[i].time < t) i++;
    const a = s[i - 1];
    const b = s[i];
    const f = (t - a.time) / (b.time - a.time);
    const ka = a.kart;
    const kb = b.kart;
    const near = f < 0.5 ? ka : kb;
    // Changed places with somebody: it doesn't drive there.
    const fast = Math.max(Math.hypot(ka.vx, ka.vz), Math.hypot(kb.vx, kb.vz));
    if (Math.hypot(kb.x - ka.x, kb.z - ka.z) > JUMP + 1.5 * fast * (b.time - a.time)) return near;
    return {
      ...near,
      x: lerp(ka.x, kb.x, f),
      y: lerp(ka.y, kb.y, f),
      z: lerp(ka.z, kb.z, f),
      yaw: lerpAngle(ka.yaw, kb.yaw, f),
      vx: lerp(ka.vx, kb.vx, f),
      vy: lerp(ka.vy, kb.vy, f),
      vz: lerp(ka.vz, kb.vz, f),
      steer: lerp(ka.steer, kb.steer, f),
      boost: lerp(ka.boost, kb.boost, f),
      spin: lerp(ka.spin, kb.spin, f),
      driftCharge: lerp(ka.driftCharge, kb.driftCharge, f),
    };
  }
}
