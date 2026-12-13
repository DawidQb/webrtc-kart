import { describe, expect, it } from 'vitest';
import {
  bumpKart,
  createKart,
  driftTier,
  forwardSpeed,
  KART,
  NO_INPUT,
  speedOf,
  stepKart,
  type KartEvent,
  type KartInput,
  type KartState,
} from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { getTrack } from '../src/tracks';
import { Track } from '../src/tracks/track';
import { coastal } from '../src/tracks/coastal';
import { autodrive } from './helpers/autodriver';

const track = getTrack('coastal');
/** A huge, very wide oval so long drifts never reach a barrier. */
const wide = new Track({
  ...coastal,
  points: [
    [0, 0, 0],
    [400, 0, 0],
    [600, 0, -300],
    [400, 0, -600],
    [0, 0, -600],
    [-200, 0, -300],
  ],
  halfWidth: 90,
  shoulder: 5,
  ramps: [],
  boostPads: [],
});
const GAS: KartInput = { ...NO_INPUT, throttle: 1 };

function kartAt(s: number, d = 0): KartState {
  const p = track.pointAt(s, d);
  return createKart(track, p.x, p.z, p.yaw);
}

function run(k: KartState, input: KartInput | ((k: KartState) => KartInput), seconds: number) {
  const events: KartEvent[] = [];
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    events.push(...stepKart(k, typeof input === 'function' ? input(k) : input, track, SIM_DT));
  }
  return events;
}

describe('acceleration and braking', () => {
  it('reaches ~90% of top speed in about 3 s and never exceeds it on road', () => {
    const k = kartAt(20); // start straight
    run(k, GAS, 1);
    expect(forwardSpeed(k)).toBeGreaterThan(10);
    run(k, GAS, 2.2);
    expect(forwardSpeed(k)).toBeGreaterThan(KART.maxSpeed * 0.88);
    run(k, GAS, 1.5);
    expect(forwardSpeed(k)).toBeLessThanOrEqual(KART.maxSpeed + 0.01);
  });

  it('brakes hard, then reverses slowly', () => {
    const k = kartAt(20);
    run(k, GAS, 2);
    const v = forwardSpeed(k);
    run(k, { ...NO_INPUT, brake: 1 }, 0.4);
    expect(forwardSpeed(k)).toBeLessThan(v - 10);
    run(k, { ...NO_INPUT, brake: 1 }, 3);
    expect(forwardSpeed(k)).toBeLessThan(0);
    expect(forwardSpeed(k)).toBeGreaterThanOrEqual(-KART.reverseMaxSpeed - 0.01);
  });

  it('throttle while rolling backwards stops the kart and drives it forward', () => {
    const k = kartAt(20);
    run(k, { ...NO_INPUT, brake: 1 }, 3);
    expect(forwardSpeed(k)).toBeLessThan(-3);
    run(k, GAS, 1);
    expect(forwardSpeed(k)).toBeGreaterThan(2);
  });

  it('coasts down without input', () => {
    const k = kartAt(20);
    run(k, GAS, 2);
    const v = forwardSpeed(k);
    run(k, NO_INPUT, 1);
    expect(forwardSpeed(k)).toBeLessThan(v);
    expect(forwardSpeed(k)).toBeGreaterThan(0);
  });
});

describe('surfaces', () => {
  it('off-road caps speed much lower than road', () => {
    const k = kartAt(20, track.halfWidth + 3);
    run(k, (s) => ({ ...GAS, steer: s.d < track.halfWidth + 2.5 ? 0.3 : -0.3 }), 4);
    expect(track.surface(track.project(k.x, k.y, k.z))).toBe('offroad');
    expect(speedOf(k)).toBeLessThanOrEqual(KART.offroadMaxSpeed + 0.5);
  });
});

describe('steering', () => {
  it('positive steer turns left (d grows)', () => {
    const k = kartAt(20);
    run(k, GAS, 1);
    const d0 = k.d;
    run(k, { ...GAS, steer: 1 }, 0.5);
    expect(k.d).toBeGreaterThan(d0);
  });

  it('does not turn when standing still', () => {
    const k = kartAt(20);
    const yaw = k.yaw;
    run(k, { ...NO_INPUT, steer: 1 }, 1);
    expect(k.yaw).toBeCloseTo(yaw, 5);
  });
});

describe('drifting and mini-turbo', () => {
  function driftFor(seconds: number) {
    const p = wide.pointAt(30, 0);
    const k = createKart(wide, p.x, p.z, p.yaw);
    const events: KartEvent[] = [];
    const go = (input: KartInput, secs: number) => {
      for (let i = 0; i < Math.round(secs / SIM_DT); i++)
        events.push(...stepKart(k, input, wide, SIM_DT));
    };
    go(GAS, 2);
    go({ ...GAS, steer: 1, drift: true }, seconds);
    expect(k.drifting).toBe(true);
    go({ ...GAS, steer: 0 }, SIM_DT);
    return { k, events };
  }

  it('maps charge to tiers', () => {
    expect(driftTier(0)).toBe(0);
    expect(driftTier(KART.tier1)).toBe(1);
    expect(driftTier(KART.tier2)).toBe(2);
  });

  it('a short drift gives no boost', () => {
    const { k, events } = driftFor(0.3);
    expect(events.some((e) => e.type === 'drift-start')).toBe(true);
    expect(events.some((e) => e.type === 'mini-turbo')).toBe(false);
    expect(k.boost).toBe(0);
  });

  it('a medium drift gives a blue (tier 1) mini-turbo', () => {
    const { k, events } = driftFor(1.0);
    expect(events).toContainEqual({ type: 'drift-tier', tier: 1 });
    expect(events).toContainEqual({ type: 'mini-turbo', tier: 1 });
    expect(k.boost).toBeGreaterThan(KART.miniTurbo1 - 0.1);
  });

  it('a long drift gives an orange (tier 2) mini-turbo that lasts longer', () => {
    const { k, events } = driftFor(1.8);
    expect(events).toContainEqual({ type: 'mini-turbo', tier: 2 });
    expect(k.boost).toBeGreaterThan(KART.miniTurbo1);
  });

  it('needs speed and a steering direction to start', () => {
    const k = kartAt(20);
    run(k, { ...NO_INPUT, drift: true, steer: 1 }, 0.5);
    expect(k.drifting).toBe(false);
    const k2 = kartAt(20);
    run(k2, GAS, 2);
    run(k2, { ...GAS, drift: true }, 0.5);
    expect(k2.drifting).toBe(false);
  });

  it('boost raises speed above the normal top speed', () => {
    const k = kartAt(20);
    run(k, GAS, 4);
    k.boost = 1;
    run(k, GAS, 0.5);
    expect(forwardSpeed(k)).toBeGreaterThan(KART.maxSpeed + 2);
  });
});

describe('walls', () => {
  it('stops karts at the barrier, bounces them back and costs speed', () => {
    const k = kartAt(20);
    run(k, GAS, 2);
    const v0 = speedOf(k);
    const events = run(k, { ...GAS, steer: 1 }, 2.5);
    const hits = events.filter((e) => e.type === 'wall');
    expect(hits.length).toBeGreaterThan(0);
    expect(Math.abs(k.d)).toBeLessThanOrEqual(track.wallOffset - KART.radius + 0.01);
    expect(speedOf(k)).toBeLessThan(v0 + 1);
  });
});

describe('boost pads and ramps', () => {
  it('a boost pad gives a boost', () => {
    const pad = track.def.boostPads[0];
    const k = kartAt(pad.at * track.length - 15, pad.offset);
    const events = run(k, GAS, 1.5);
    expect(events.some((e) => e.type === 'boost-pad')).toBe(true);
  });

  it('the ramp launches the kart into the air and it lands', () => {
    const r = track.def.ramps[0];
    const k = kartAt(r.at * track.length - 40, r.offset);
    let airborne = 0;
    const events: KartEvent[] = [];
    for (let i = 0; i < 4 / SIM_DT; i++) {
      events.push(...stepKart(k, { ...GAS, steer: (r.offset - k.d) * 0.2 }, track, SIM_DT));
      if (!k.onGround) airborne += SIM_DT;
    }
    expect(events.some((e) => e.type === 'jump')).toBe(true);
    expect(events.some((e) => e.type === 'land')).toBe(true);
    expect(airborne).toBeGreaterThan(0.2);
    expect(k.onGround).toBe(true);
  });

  it('stays glued to the ground over hills (no random airtime)', () => {
    const k = kartAt(400); // hilly S-curves
    const events = run(k, (s) => autodrive(s, track), 10);
    expect(events.filter((e) => e.type === 'jump').length).toBe(0);
  });
});

describe('kart bumping', () => {
  it('pushes only the given kart, apart from the other', () => {
    const a = kartAt(20, 0.5);
    const b = kartAt(20, -0.5);
    const bx = b.x;
    expect(bumpKart(a, b.x, b.z, b.vx, b.vz)).toBe(true);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1);
    expect(b.x).toBe(bx);
  });

  it('ignores karts that do not touch', () => {
    const a = kartAt(20, 4);
    const b = kartAt(20, -4);
    expect(bumpKart(a, b.x, b.z, 0, 0)).toBe(false);
  });
});

describe('full lap', () => {
  it('an autodriver completes a lap in 35–60 s without getting stuck', () => {
    const k = kartAt(-5);
    let travelled = 0;
    let prevS = k.s;
    let t = 0;
    let slowFor = 0;
    while (travelled < track.length && t < 90) {
      stepKart(k, autodrive(k, track), track, SIM_DT);
      travelled += track.deltaS(k.s, prevS);
      prevS = k.s;
      t += SIM_DT;
      slowFor = speedOf(k) < 3 ? slowFor + SIM_DT : 0;
      expect(slowFor).toBeLessThan(2);
    }
    expect(travelled).toBeGreaterThanOrEqual(track.length);
    expect(t).toBeGreaterThan(35);
    expect(t).toBeLessThan(60);
  });
});
