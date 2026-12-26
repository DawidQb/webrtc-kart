import type { Conditions, Track } from '../tracks/track';

/** Player/AI controls for one simulation step. */
export interface KartInput {
  /** 0..1 */
  throttle: number;
  /** 0..1 (brake, then reverse) */
  brake: number;
  /** -1..1, positive = turn left */
  steer: number;
  drift: boolean;
  item: boolean;
}

export const NO_INPUT: KartInput = { throttle: 0, brake: 0, steer: 0, drift: false, item: false };

export type DriftTier = 0 | 1 | 2;

export interface KartState {
  x: number;
  y: number;
  z: number;
  /** Heading (radians); forward = (sin yaw, cos yaw). */
  yaw: number;
  /** Horizontal velocity (m/s). */
  vx: number;
  vz: number;
  /** Vertical velocity (m/s). */
  vy: number;
  onGround: boolean;
  /** Track projection hint (segment index). */
  hint: number;
  /** Lap distance and lateral offset from the last projection. */
  s: number;
  d: number;
  drifting: boolean;
  /** -1 or 1 (direction of the current drift, + = left). */
  driftDir: number;
  /** Seconds spent in the current drift (charges the mini-turbo). */
  driftCharge: number;
  /** Remaining boost seconds. */
  boost: number;
  /** Remaining spin-out seconds (no control). */
  spin: number;
  /** Visual-only: smoothed steering for wheel/body animation. */
  steerVis: number;
  /** Previous step's drift button, to detect presses/releases. */
  driftHeld: boolean;
  /** Depth of the water the kart is driving through (m). */
  wading: number;
  /** Pulled along (+) or held back (-) by a power-up: change of its top speed (m/s). */
  tow: number;
}

export type KartEvent =
  | { type: 'wall'; impact: number }
  | { type: 'drift-start' }
  | { type: 'drift-tier'; tier: DriftTier }
  | { type: 'mini-turbo'; tier: DriftTier }
  | { type: 'boost-pad' }
  /** Drove into deep water. */
  | { type: 'splash'; speed: number }
  | { type: 'jump' }
  | { type: 'land'; impact: number };

/** Tuning. Speeds in m/s, times in s. */
export const KART = {
  radius: 0.95,
  maxSpeed: 24,
  offroadMaxSpeed: 12,
  boostMaxSpeed: 32,
  reverseMaxSpeed: 8,
  accel: 13,
  boostAccel: 30,
  brakeDecel: 30,
  coastDecel: 4,
  offroadDecel: 18,
  steerRate: 2.3,
  /** Yaw rate while drifting: base outward arc plus steering adjustment. */
  driftBaseRate: 1.0,
  driftSteerRate: 0.6,
  grip: 9,
  driftGrip: 2.2,
  airGrip: 0.4,
  gravity: 24,
  /** No ramp throws a kart up faster than this (m/s), whichever side it is hit from. */
  maxLaunch: 13,
  driftMinSpeed: 10,
  /** Drift seconds needed for tier 1 (blue) and tier 2 (orange). */
  tier1: 0.9,
  tier2: 2.0,
  miniTurbo1: 0.6,
  miniTurbo2: 1.2,
  boostPadTime: 1.1,
  wallRestitution: 0.35,
  wallSpeedKeep: 0.7,
  spinDecel: 14,
  /** Water on the road: it slows from `wadeFrom` metres on, down to `wadeMaxSpeed` at `wadeFull`. */
  wadeFrom: 0.08,
  wadeFull: 0.7,
  wadeMaxSpeed: 7,
} as const;

/** The highest speed the water leaves a kart: `top` on wet ground, a crawl when deep. */
export function wadingSpeed(depth: number, top: number): number {
  const f = Math.min(1, Math.max(0, (depth - KART.wadeFrom) / (KART.wadeFull - KART.wadeFrom)));
  return top + (Math.min(top, KART.wadeMaxSpeed) - top) * f;
}

/** Max height difference for two things to count as being on the same level of road. */
export const LEVEL_GAP = 2.5;

export function sameLevel(ya: number, yb: number): boolean {
  return Math.abs(ya - yb) < LEVEL_GAP;
}

export function driftTier(charge: number): DriftTier {
  return charge >= KART.tier2 ? 2 : charge >= KART.tier1 ? 1 : 0;
}

/**
 * A kart at rest at (x, z). Pass the road height `y` where the track crosses itself
 * (e.g. Track.pointAt's y), so the kart lands on the right level.
 */
export function createKart(track: Track, x: number, z: number, yaw: number, y = 0): KartState {
  const p = track.project(x, y, z);
  return {
    x,
    y: track.groundHeight(p),
    z,
    yaw,
    vx: 0,
    vz: 0,
    vy: 0,
    onGround: true,
    hint: p.index,
    s: p.s,
    d: p.d,
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    boost: 0,
    spin: 0,
    steerVis: 0,
    driftHeld: false,
    wading: 0,
    tow: 0,
  };
}

export function forwardSpeed(k: KartState): number {
  return k.vx * Math.sin(k.yaw) + k.vz * Math.cos(k.yaw);
}

export function speedOf(k: KartState): number {
  return Math.hypot(k.vx, k.vz);
}

/**
 * Advance one kart by dt. Mutates `k`; returns events for sound/effects. `cond`: what the sea
 * is doing to the road (nothing, on most tracks).
 */
export function stepKart(
  k: KartState,
  input: KartInput,
  track: Track,
  dt: number,
  cond: Conditions | null = null,
): KartEvent[] {
  const events: KartEvent[] = [];
  const fx = Math.sin(k.yaw);
  const fz = Math.cos(k.yaw);
  // Driver's left.
  const lx = fz;
  const lz = -fx;
  let vF = k.vx * fx + k.vz * fz;
  let vL = k.vx * lx + k.vz * lz;

  const proj0 = track.project(k.x, k.y, k.z, k.hint);
  const offroad = track.surface(proj0) === 'offroad';
  const spinning = k.spin > 0;
  const ctl = spinning ? { ...input, throttle: 0, brake: 0, steer: 0, drift: false } : input;

  // --- Drift state machine ---
  const pressed = ctl.drift && !k.driftHeld;
  k.driftHeld = ctl.drift;
  if (
    !k.drifting &&
    pressed &&
    k.onGround &&
    vF > KART.driftMinSpeed &&
    Math.abs(ctl.steer) > 0.2
  ) {
    k.drifting = true;
    k.driftDir = Math.sign(ctl.steer);
    k.driftCharge = 0;
    events.push({ type: 'drift-start' });
  }
  if (k.drifting) {
    const releasing = !ctl.drift;
    const tooSlow = vF < KART.driftMinSpeed * 0.6;
    if (releasing || tooSlow || spinning) {
      const tier = driftTier(k.driftCharge);
      if (releasing && tier > 0) {
        k.boost = Math.max(k.boost, tier === 2 ? KART.miniTurbo2 : KART.miniTurbo1);
        events.push({ type: 'mini-turbo', tier });
      }
      k.drifting = false;
      k.driftCharge = 0;
    } else if (k.onGround) {
      const before = driftTier(k.driftCharge);
      // Steering into the drift charges faster.
      k.driftCharge += dt * (0.7 + 0.5 * Math.max(0, ctl.steer * k.driftDir));
      const after = driftTier(k.driftCharge);
      if (after > before) events.push({ type: 'drift-tier', tier: after });
    }
  }

  // --- Engine, brakes, drag (along forward axis) ---
  const boosting = k.boost > 0;
  const depth = cond && k.onGround ? Math.max(0, cond.depth(proj0)) : 0;
  if (depth > 0.25 && k.wading <= 0.25) events.push({ type: 'splash', speed: Math.abs(vF) });
  k.wading = depth;
  const wet = depth > KART.wadeFrom;
  const top = wadingSpeed(
    depth,
    (boosting ? KART.boostMaxSpeed : offroad ? KART.offroadMaxSpeed : KART.maxSpeed) +
      (offroad || boosting ? Math.min(0, k.tow) : k.tow),
  );
  if (k.onGround) {
    if (boosting) {
      vF += KART.boostAccel * dt;
    } else if (ctl.throttle > 0 && vF >= -0.5) {
      vF += ctl.throttle * KART.accel * Math.max(0, 1 - vF / top) * dt * 1.6;
    } else if (ctl.throttle > 0) {
      // Rolling backwards with the throttle pressed: brake toward a stop first.
      vF = Math.min(0, vF + ctl.throttle * KART.brakeDecel * dt);
    }
    if (ctl.brake > 0) {
      if (vF > 0.5) vF = Math.max(0, vF - ctl.brake * KART.brakeDecel * dt);
      else vF = Math.max(-KART.reverseMaxSpeed, vF - ctl.brake * KART.accel * 0.6 * dt);
    }
    if (ctl.throttle === 0 && ctl.brake === 0 && !boosting) {
      vF -= Math.sign(vF) * Math.min(Math.abs(vF), KART.coastDecel * dt);
    }
    if (spinning) vF -= Math.sign(vF) * Math.min(Math.abs(vF), KART.spinDecel * dt);
    if (k.tow > 0 && !spinning && ctl.brake === 0 && vF < top)
      vF = Math.min(top, vF + k.tow * 1.5 * dt);
    // Above the surface's top speed (e.g. entering grass), bleed speed quickly.
    if (vF > top)
      vF = Math.max(top, vF - (offroad || wet ? KART.offroadDecel : KART.brakeDecel) * dt);
  }

  // --- Steering ---
  if (spinning) {
    k.yaw += 9 * dt;
  } else {
    const speedFactor = Math.min(1, Math.abs(vF) / 6) * (1 - Math.min(0.35, Math.abs(vF) / 120));
    let yawRate: number;
    if (k.drifting) {
      yawRate = k.driftDir * (KART.driftBaseRate + KART.driftSteerRate * ctl.steer * k.driftDir);
    } else {
      yawRate = ctl.steer * KART.steerRate * speedFactor * Math.sign(vF || 1);
    }
    if (!k.onGround) yawRate *= 0.3;
    k.yaw += yawRate * dt;
  }
  k.steerVis += (ctl.steer - k.steerVis) * Math.min(1, dt * 10);

  // --- Grip: lateral velocity decays toward the new heading ---
  const grip = !k.onGround ? KART.airGrip : k.drifting ? KART.driftGrip : KART.grip;
  // Re-express velocity in the rotated frame.
  const nfx = Math.sin(k.yaw);
  const nfz = Math.cos(k.yaw);
  const vxW = fx * vF + lx * vL;
  const vzW = fz * vF + lz * vL;
  vF = vxW * nfx + vzW * nfz;
  vL = vxW * nfz + vzW * -nfx;
  vL *= Math.exp(-grip * dt);
  k.vx = nfx * vF + nfz * vL;
  k.vz = nfz * vF - nfx * vL;

  const push = cond && k.onGround ? cond.push(proj0) : null;
  if (push) {
    k.vx += push.x * dt;
    k.vz += push.z * dt;
  }

  // --- Integrate position ---
  k.x += k.vx * dt;
  k.z += k.vz * dt;
  let p = track.project(k.x, k.y, k.z, k.hint);
  const ground = track.groundHeight(p) + (cond?.lift(p) ?? 0);
  if (k.onGround) {
    const prevY = k.y;
    if (ground < prevY - 0.3) {
      // Ground fell away (ramp lip): launch with the current vertical speed.
      k.onGround = false;
      k.vy = Math.min(k.vy, KART.maxLaunch);
      k.y = prevY + k.vy * dt;
      events.push({ type: 'jump' });
    } else {
      k.y = ground;
      k.vy = (ground - prevY) / dt;
    }
  } else {
    k.vy -= KART.gravity * dt;
    k.y += k.vy * dt;
    if (k.y <= ground) {
      events.push({ type: 'land', impact: -k.vy });
      k.y = ground;
      k.vy = 0;
      k.onGround = true;
    }
  }

  // --- Boulders ---
  for (const r of cond?.rocks?.() ?? []) {
    const gap = r.r + KART.radius;
    const dx = k.x - r.x;
    const dz = k.z - r.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= gap || dist < 1e-6) continue;
    const [nx, nz] = [dx / dist, dz / dist];
    k.x = r.x + nx * gap;
    k.z = r.z + nz * gap;
    const vn = -(k.vx * nx + k.vz * nz);
    if (vn > 0) {
      k.vx += (1 + KART.wallRestitution) * vn * nx;
      k.vz += (1 + KART.wallRestitution) * vn * nz;
      events.push({ type: 'wall', impact: vn });
      if (vn > 4) {
        k.drifting = false;
        k.driftCharge = 0;
      }
    }
    p = track.project(k.x, k.y, k.z, p.index);
  }

  // --- Barriers ---
  const limit = track.wallOffset - KART.radius;
  if (Math.abs(p.d) > limit) {
    const side = Math.sign(p.d);
    // Outward wall normal = driver's-left of the track tangent times side.
    const nx = p.tz * side;
    const nz = -p.tx * side;
    const over = Math.abs(p.d) - limit;
    k.x -= nx * over;
    k.z -= nz * over;
    const vn = k.vx * nx + k.vz * nz;
    if (vn > 0) {
      k.vx -= (1 + KART.wallRestitution) * vn * nx;
      k.vz -= (1 + KART.wallRestitution) * vn * nz;
      const keep = 1 - (1 - KART.wallSpeedKeep) * Math.min(1, vn / 10);
      k.vx *= keep;
      k.vz *= keep;
      events.push({ type: 'wall', impact: vn });
      if (vn > 4) {
        k.drifting = false;
        k.driftCharge = 0;
      }
    }
    p = track.project(k.x, k.y, k.z, p.index);
  }

  // --- Boost pads ---
  if (k.onGround && k.wading < 0.25 && (track.onBoostPad(p) || cond?.boosts?.(p))) {
    if (k.boost < KART.boostPadTime * 0.8) events.push({ type: 'boost-pad' });
    k.boost = Math.max(k.boost, KART.boostPadTime);
  }

  k.boost = Math.max(0, k.boost - dt);
  k.spin = Math.max(0, k.spin - dt);
  k.hint = p.index;
  k.s = p.s;
  k.d = p.d;
  return events;
}

/**
 * Push `k` out of another kart (at ox, oz moving ovx, ovz). Only `k` is changed, so each
 * client can resolve bumps for the karts it owns.
 */
export function bumpKart(
  k: KartState,
  ox: number,
  oz: number,
  ovx: number,
  ovz: number,
  oy = k.y,
): boolean {
  // Karts on different levels (bridge vs underpass) never touch.
  if (!sameLevel(k.y, oy)) return false;
  const dx = k.x - ox;
  const dz = k.z - oz;
  const dist = Math.hypot(dx, dz);
  const min = KART.radius * 2;
  if (dist >= min || dist < 1e-6) return false;
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = min - dist;
  k.x += nx * overlap * 0.5;
  k.z += nz * overlap * 0.5;
  // Exchange the closing velocity along the normal (equal masses), half applied to us.
  const rel = (k.vx - ovx) * nx + (k.vz - ovz) * nz;
  if (rel < 0) {
    const j = -rel * 0.6 + 1.5;
    k.vx += nx * j;
    k.vz += nz * j;
  } else {
    k.vx += nx * 1.5;
    k.vz += nz * 1.5;
  }
  return true;
}

/** Copy only the fields needed for render interpolation. */
export interface KartPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export function poseOf(k: KartState): KartPose {
  return { x: k.x, y: k.y, z: k.z, yaw: k.yaw };
}

export function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}
