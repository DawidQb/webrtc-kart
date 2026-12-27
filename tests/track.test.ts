import { describe, expect, it } from 'vitest';
import { getTrack, TRACK_DEFS } from '../src/tracks';
import { CHECKPOINT_COUNT } from '../src/tracks/track';
import { mulberry32 } from '../src/util/rng';
import type { TrackId } from '../src/tracks/types';

for (const id of Object.keys(TRACK_DEFS) as TrackId[]) {
  describe(`track: ${id}`, () => {
    const t = getTrack(id);

    it('has a lap length that gives ~45–60 s laps (Kielce, Baltic: ~60–75 s, Malta ~3 min, true-scale towns: one of 4–7 min)', () => {
      // Top speed ~28 m/s, typical average ~18–21 m/s. Kielce and the Baltic are longer on
      // purpose, so more of the real places (and the whole pier) fit.
      const lengths: Partial<Record<TrackId, [number, number]>> = {
        kielce: [1450, 1750],
        baltic: [1550, 1700],
        malta: [4200, 4500],
        paintings: [1850, 2050],
        reef: [1800, 1920],
        'zywiec-real': [5000, 5600],
        'kielce-real': [7800, 8200],
        'kielce-hd': [7800, 8200],
        'neukoelln-real': [8800, 9300],
      };
      const [min, max] = lengths[id] ?? [800, 1250];
      expect(t.length).toBeGreaterThan(min);
      expect(t.length).toBeLessThan(max);
    });

    it('never bends tighter than the corridor (no folded inner walls)', () => {
      for (let i = 0; i < t.n; i++) {
        expect(t.curvatureRadius(i, 6), `sample ${i}`).toBeGreaterThan(t.wallOffset + 1);
      }
    });

    it('distant parts of the track never overlap (unless one passes over the other)', () => {
      const need = 2 * t.wallOffset + 2;
      for (let i = 0; i < t.n; i += 2) {
        for (let j = i + 2; j < t.n; j += 2) {
          const ds = Math.abs(t.deltaS(t.sAt(i), t.sAt(j)));
          if (ds < Math.PI * need) continue; // neighbours along the track
          const dist = Math.hypot(t.px[i] - t.px[j], t.pz[i] - t.pz[j]);
          const dy = Math.abs(t.py[i] - t.py[j]);
          if (dy >= 6) continue; // bridge over underpass
          // (Asserting millions of good pairs is slow: only report the bad ones.)
          if (dist < need) expect(dist, `samples ${i} and ${j}`).toBeGreaterThanOrEqual(need);
        }
      }
    });

    it('has gentle slopes', () => {
      for (let i = 0; i < t.n; i++) {
        const j = (i + 1) % t.n;
        expect(Math.abs(t.py[j] - t.py[i]) / (t.length / t.n)).toBeLessThan(0.15);
      }
    });

    it('project() inverts pointAt() across the corridor', () => {
      const rnd = mulberry32(7);
      for (let k = 0; k < 300; k++) {
        const s = rnd() * t.length;
        const d = (rnd() * 2 - 1) * t.wallOffset;
        const p = t.pointAt(s, d);
        const pr = t.project(p.x, p.y, p.z);
        expect(Math.abs(t.deltaS(pr.s, s))).toBeLessThan(1);
        expect(pr.d).toBeCloseTo(d, 0);
      }
    });

    it('a local (hinted) lookup agrees with a global one', () => {
      const rnd = mulberry32(11);
      for (let k = 0; k < 100; k++) {
        const p = t.pointAt(rnd() * t.length, (rnd() * 2 - 1) * t.halfWidth);
        const global = t.project(p.x, p.y, p.z);
        const local = t.project(p.x, p.y, p.z, (global.index + 5) % t.n);
        expect(local.index).toBe(global.index);
      }
    });

    it('the left side is positive d (+ = left of travel)', () => {
      const p = t.pointAt(10, 3);
      const forward = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) };
      const c = t.pointAt(10, 0);
      // Driver's left with +y up and facing `forward` is (fz, -fx).
      const left = { x: forward.z, z: -forward.x };
      expect((p.x - c.x) * left.x + (p.z - c.z) * left.z).toBeCloseTo(3, 1);
    });

    it('classifies road / off-road', () => {
      const on = t.pointAt(100, t.halfWidth - 0.5);
      const off = t.pointAt(100, t.halfWidth + 2);
      expect(t.surface(t.project(on.x, on.y, on.z))).toBe('road');
      expect(t.surface(t.project(off.x, off.y, off.z))).toBe('offroad');
    });

    it('places a staggered 2-wide grid behind the line, on the road', () => {
      const slots = Array.from({ length: 4 }, (_, i) => t.gridSlot(i));
      slots.forEach((p, i) => {
        const pr = t.project(p.x, p.y, p.z);
        expect(t.deltaS(pr.s, 0)).toBeLessThan(0);
        expect(Math.abs(pr.d)).toBeLessThan(t.halfWidth - 1);
        for (let j = 0; j < i; j++) {
          expect(Math.hypot(p.x - slots[j].x, p.z - slots[j].z)).toBeGreaterThan(3);
        }
      });
      expect(t.project(slots[0].x, 0, slots[0].z).d).toBeGreaterThan(0);
      expect(t.project(slots[1].x, 0, slots[1].z).d).toBeLessThan(0);
    });

    it('puts item boxes and boost pads on the road', () => {
      for (const b of t.itemBoxes()) expect(t.surface(t.project(b.x, b.y, b.z))).toBe('road');
      for (const b of t.def.boostPads) {
        const p = t.pointAt(b.at * t.length + 1, b.offset);
        const pr = t.project(p.x, p.y, p.z);
        expect(t.surface(pr)).toBe('road');
        expect(t.onBoostPad(pr)).toBe(true);
      }
    });

    it('raises the ground on ramps and drops it at the end', () => {
      for (const r of t.def.ramps) {
        const s0 = r.at * t.length;
        const h = (s: number) => {
          const p = t.pointAt(s, r.offset);
          const pr = t.project(p.x, p.y, p.z);
          return t.groundHeight(pr) - pr.centerY;
        };
        expect(h(s0 - 1)).toBeCloseTo(0);
        expect(h(s0 + r.length - 0.5)).toBeGreaterThan(r.height * 0.8);
        expect(h(s0 + r.length + 1)).toBeCloseTo(0);
      }
    });

    it('splits the lap into ordered checkpoints', () => {
      expect(t.checkpointAt(0)).toBe(0);
      expect(t.checkpointAt(t.length - 0.01)).toBe(CHECKPOINT_COUNT - 1);
      let prev = 0;
      for (let s = 0; s < t.length; s += 5) {
        const c = t.checkpointAt(s);
        expect(c).toBeGreaterThanOrEqual(prev);
        prev = c;
      }
    });
  });
}

describe('lap distance helpers', () => {
  const t = getTrack('coastal');
  it('wraps and measures shortest differences', () => {
    expect(t.wrapS(-1)).toBeCloseTo(t.length - 1);
    expect(t.deltaS(1, t.length - 1)).toBeCloseTo(2);
    expect(t.deltaS(t.length - 1, 1)).toBeCloseTo(-2);
  });
});
