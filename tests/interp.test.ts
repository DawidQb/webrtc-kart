import { describe, expect, it } from 'vitest';
import { ClockSync, MAX_EXTRAPOLATION, SnapshotBuffer } from '../src/net/interp';
import type { NetKart } from '../src/net/protocol';

const kart = (x: number, yaw = 0, vx = 0): NetKart => ({
  slot: 1,
  x,
  y: 0,
  z: 0,
  yaw,
  vx,
  vy: 0,
  vz: 0,
  drifting: false,
  driftDir: 0,
  onGround: true,
  boost: 0,
  spin: 0,
  driftCharge: 0,
  steer: 0,
});

describe('SnapshotBuffer', () => {
  it('interpolates between snapshots, even when they arrive out of order', () => {
    const b = new SnapshotBuffer();
    b.push(1.0, kart(10));
    b.push(1.1, kart(12)); // arrives before 1.05
    b.push(1.05, kart(11));
    b.push(1.05, kart(99)); // duplicate ignored
    expect(b.sample(1.025)!.x).toBeCloseTo(10.5);
    expect(b.sample(1.075)!.x).toBeCloseTo(11.5);
    expect(b.sample(0.5)!.x).toBe(10); // before the first: hold
  });

  it('interpolates yaw the short way round', () => {
    const b = new SnapshotBuffer();
    b.push(0, kart(0, 3.0));
    b.push(1, kart(0, -3.0));
    const yaw = b.sample(0.5)!.yaw;
    expect(Math.abs(Math.abs(yaw) - Math.PI)).toBeLessThan(0.01);
  });

  it('extrapolates briefly with velocity, then waits', () => {
    const b = new SnapshotBuffer();
    b.push(0, kart(0, 0, 20));
    expect(b.sample(0.1)!.x).toBeCloseTo(2);
    expect(b.sample(5)!.x).toBeCloseTo(20 * MAX_EXTRAPOLATION);
  });

  it('forgets old snapshots', () => {
    const b = new SnapshotBuffer();
    for (let i = 0; i < 300; i++) b.push(i / 30, kart(i));
    expect(b.size).toBeLessThan(40);
  });
});

describe('ClockSync', () => {
  it('estimates the clock offset from the least-delayed packets', () => {
    const c = new ClockSync();
    // The sender's clock is 2 s behind ours; latency 40–90 ms.
    for (let i = 0; i < 50; i++) {
      const sent = i / 30;
      c.observe(sent, sent + 2 + 0.04 + ((i * 7) % 5) * 0.0125);
    }
    expect(c.offset).toBeCloseTo(2.04, 3);
    expect(c.toSender(10)).toBeCloseTo(7.96, 3);
  });
});
