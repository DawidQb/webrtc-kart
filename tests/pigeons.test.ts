// @vitest-environment jsdom
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { CALLS, coo, Cooing } from '../src/audio/coo';
import { AudioEngine } from '../src/audio/engine';
import { RaceAudio } from '../src/audio/race-audio';
import { LAPS } from '../src/game/race';
import { getTrack } from '../src/tracks';
import { Kit } from '../src/tracks/kit';
import { PIGEONS, SITES } from '../src/tracks/pigeons';
import { Aviary, birdParts, BREEDS, restPose, SIZE } from '../src/tracks/pigeons/birds';
import {
  ALARM,
  Courier,
  Flyer,
  headBob,
  JUMPY,
  Percher,
  Strutter,
  type Spot,
} from '../src/tracks/pigeons/flock';
import {
  breadRing,
  dovecote,
  fountain,
  granny,
  greatNest,
  litter,
  monument,
  sack,
  weeds,
} from '../src/tracks/pigeons/props';
import { cast } from '../src/tracks/pigeons/scenery';
import { roofTop, wire } from '../src/tracks/pigeons/town';
import { buildTrackView } from '../src/tracks/track-mesh';
import { mulberry32 } from '../src/util/rng';
import { fakeFactory } from './helpers/fake-audio';

const t = getTrack('pigeons');
const DT = 1 / 60;

/** Distance beyond the barrier (negative: inside the corridor). */
const clear = (x: number, z: number) => {
  let d = Infinity;
  for (let i = 0; i < t.n; i++) d = Math.min(d, Math.hypot(x - t.px[i], z - t.pz[i]));
  return d - t.wallOffset;
};

describe('Pigeon World', () => {
  it('is a short track raced over the usual three laps', () => {
    expect(t.length).toBeLessThan(1150);
    expect(t.def.laps ?? LAPS).toBe(3);
  });

  it('climbs onto the roofs and comes down again', () => {
    const mid = t.pointAt(((PIGEONS.roofs.from + PIGEONS.roofs.to) / 2) * t.length, 0);
    expect(mid.y).toBeGreaterThan(8);
    expect(t.pointAt(0, 0).y).toBeCloseTo(0, 1);
  });

  describe('things beside the road', () => {
    const kit = new Kit();
    beforeAll(() => {
      greatNest(kit, clear);
      breadRing(kit, t);
      dovecote(kit);
      fountain(kit);
      monument(kit);
      granny(kit);
      sack(kit);
      litter(kit, clear);
      weeds(kit, clear);
      roofTop(kit, t);
      wire(kit, t);
    });

    it('nothing low enough to hit stands inside the barriers', () => {
      const hits: string[] = [];
      for (const { name, parts } of kit.footprints) {
        // The ring stands across the road on purpose: checked below, more exactly.
        if (name === 'ring') continue;
        for (const b of parts) {
          for (let i = 0; i < t.n; i += 2) {
            const x = Math.max(b.min.x, Math.min(b.max.x, t.px[i]));
            const z = Math.max(b.min.z, Math.min(b.max.z, t.pz[i]));
            const y = t.py[i];
            // Boxes of slanting sticks are larger than the sticks: allow for a little.
            if (
              Math.hypot(x - t.px[i], z - t.pz[i]) < t.wallOffset - 1 &&
              b.min.y < y + 6 &&
              b.max.y > y + 0.2
            )
              hits.push(name);
          }
        }
      }
      expect([...new Set(hits)]).toEqual([]);
    });

    it('karts fit through the bread ring', () => {
      const ring = new Kit();
      breadRing(ring, t);
      const g = ring.build(new THREE.MeshBasicMaterial()).geometry.getAttribute('position');
      const s = PIGEONS.ring * t.length;
      let low = Infinity;
      for (let k = 0; k < g.count; k++) {
        const p = t.project(g.getX(k), 0, g.getZ(k));
        expect(Math.abs(t.deltaS(s, p.s))).toBeLessThan(8);
        // (The ring's foot is under the square.)
        if (Math.abs(p.d) < t.wallOffset && g.getY(k) > 0) low = Math.min(low, g.getY(k));
      }
      expect(low).toBeGreaterThan(10);
    });

    it('the big things keep their distance from each other', () => {
      const all = Object.values(SITES);
      all.forEach((a, i) => {
        for (const b of all.slice(i + 1))
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.r + b.r);
      });
    });
  });
});

describe('the birds', () => {
  const actors = () => cast(t, clear, roofTop(new Kit(), t), wire(new Kit(), t));

  it('has every breed, with a good number of collared doves', () => {
    const all = actors();
    for (const b of BREEDS)
      expect(
        all.some((a) => a.breed === b),
        b,
      ).toBe(true);
    expect(all.filter((a) => a.breed === 'collared').length).toBeGreaterThanOrEqual(12);
    expect(all.length).toBeGreaterThan(100);
    // Walking, sitting and flying ones.
    for (const kind of [Strutter, Percher, Flyer, Courier])
      expect(all.some((a) => a instanceof kind)).toBe(true);
  });

  it('a collared dove is slim and sandy, with a black half-collar on the back of its neck', () => {
    const head = birdParts('collared').head;
    const p = head.getAttribute('position');
    const c = head.getAttribute('color');
    let back = 0;
    let front = 0;
    for (let k = 0; k < p.count; k++) {
      if (c.getX(k) > 0.05 || p.getY(k) < 0.05 || p.getY(k) > 0.2) continue;
      if (p.getZ(k) < 0.1) back++;
      else front++;
    }
    expect(back).toBeGreaterThan(5);
    expect(front).toBe(0);
    expect(SIZE.collared).toBeLessThan(SIZE.blue);
    expect(SIZE.woodpigeon).toBeGreaterThan(SIZE.blue);
  });

  it('those beside the road never walk onto it', () => {
    const may = (x: number, z: number) => clear(x, z) > 2.5;
    const p = t.pointAt(30, -20);
    const b = new Strutter('blue', mulberry32(4), { x: p.x, z: p.z, y: 0, r: 14 }, may);
    let far = 0;
    const from = { x: b.pose.x, z: b.pose.z };
    for (let k = 0; k < 60 * 60; k++) {
      b.step(DT, k * DT, []);
      expect(b.pose.flap).toBeNull();
      if (k % 20 === 0) expect(clear(b.pose.x, b.pose.z)).toBeGreaterThan(2);
      far = Math.max(far, Math.hypot(b.pose.x - from.x, b.pose.z - from.z));
    }
    expect(far).toBeGreaterThan(3);
  });

  it('those on the road are gone before a kart at full speed gets there, and come back', () => {
    for (let seed = 1; seed < 12; seed++) {
      const s = PIGEONS.flocks[0] * t.length;
      const home = t.pointAt(s, 0);
      const may = (x: number, z: number) => clear(x, z) < -1.5;
      const spot = { x: home.x, y: home.y, z: home.z, r: 8.5 };
      const b = new Strutter('checker', mulberry32(seed), spot, may, ALARM);
      const kart = { x: 0, z: 0 };
      let time = 0;
      for (let d = s - ALARM - 60; d < s + 60; d += 32 * DT) {
        const p = t.pointAt(d, 0);
        Object.assign(kart, { x: p.x, z: p.z });
        b.step(DT, (time += DT), [kart]);
        // Above the driver's head when the kart passes under it.
        if (Math.hypot(b.pose.x - p.x, b.pose.z - p.z) < 3) expect(b.pose.y).toBeGreaterThan(3.5);
      }
      expect(b.airborne).toBe(true);
      expect(b.takeoffs).toBe(1);
      for (let k = 0; k < 60 * 45; k++) b.step(DT, (time += DT), []);
      expect(b.airborne).toBe(false);
      expect(b.pose.y).toBeCloseTo(home.y);
      expect(clear(b.pose.x, b.pose.z)).toBeLessThan(0);
    }
  });

  it('those on the barrier fly up as a kart comes by, and settle in the same place', () => {
    const q = t.pointAt(200, t.wallOffset);
    const at = { x: q.x, y: q.y + 1, z: q.z, r: 0.1 };
    const b = new Strutter('collared', mulberry32(3), at, () => true, JUMPY);
    for (let k = 0; k < 600; k++) b.step(DT, k * DT, [t.pointAt(200 - JUMPY - 8, 0)]);
    expect(b.airborne).toBe(false);
    b.step(DT, 10, [t.pointAt(200 - JUMPY + 8, 0)]);
    expect(b.airborne).toBe(true);
    for (let k = 0; k < 60 * 45; k++) b.step(DT, 10 + k * DT, []);
    expect(b.airborne).toBe(false);
    expect(Math.hypot(b.pose.x - at.x, b.pose.y - at.y, b.pose.z - at.z)).toBeLessThan(0.3);
  });

  it('walks with its head still, then darting forward', () => {
    // While the body moves on one step (0.33 lengths a step), the head falls back against it.
    expect(headBob(0)).toBeGreaterThan(headBob(0.6));
    expect(headBob(0.66)).toBeLessThan(headBob(0.95));
    expect(headBob(0.9999)).toBeCloseTo(headBob(1), 2);
  });

  it('those in the air stay well above the road', () => {
    for (const a of actors().filter((x) => !(x instanceof Strutter || x instanceof Percher)))
      for (let time = 0; time < 120; time += 1.7) {
        a.step(DT, time, [] as Spot[]);
        const g = t.project(a.pose.x, 0, a.pose.z);
        const road = Math.abs(g.d) < t.wallOffset ? g.centerY : 0;
        expect(a.pose.y).toBeGreaterThan(road + 8);
        expect(a.pose.flap).not.toBeNull();
      }
  });

  it('draws folded or spread wings, never both', () => {
    const birds = new Aviary(['blue', 'blue', 'white'], []);
    birds.set(0, restPose());
    birds.set(1, { ...restPose(), flap: 0.5 });
    birds.set(2, restPose());
    birds.commit();
    const count = (name: string) =>
      (birds.group.getObjectByName(name) as THREE.InstancedMesh).count;
    expect([count('blue folded'), count('blue wing')]).toEqual([1, 2]);
    expect([count('white folded'), count('white wing')]).toEqual([1, 0]);
  });

  it('the scenery reports birds that a kart startles, once', () => {
    const view = buildTrackView(t, new THREE.Scene());
    view.update(1);
    expect(view.startled()).toEqual([]);
    const p = t.pointAt(PIGEONS.flocks[1] * t.length, 0);
    view.update(1.02, [p]);
    expect(view.startled().length).toBeGreaterThanOrEqual(7);
    expect(view.startled()).toEqual([]);
    view.dispose();
  });
});

describe('cooing', () => {
  async function engine() {
    const { ctx, factory } = fakeFactory();
    const a = new AudioEngine(factory);
    a.log = [];
    a.unlock();
    await Promise.resolve();
    return { a, ctx };
  }

  it('the collared dove calls short, long, short; the wood pigeon has five notes', () => {
    const [x, y, z] = CALLS.collared;
    expect(y.dur).toBeGreaterThan(1.5 * x.dur);
    expect(y.dur).toBeGreaterThan(1.5 * z.dur);
    expect(y.freq[1]).toBeGreaterThan(x.freq[1]);
    expect(CALLS.woodpigeon).toHaveLength(5);
    // Only the town pigeon really rolls its call.
    expect(CALLS.pigeon.every((s) => s.roll! >= 0.5)).toBe(true);
    expect(CALLS.collared.some((s) => s.roll)).toBe(false);
  });

  it('starts each note after the last', () => {
    for (const notes of Object.values(CALLS))
      notes
        .slice(1)
        .forEach((n, i) => expect(n.at).toBeGreaterThanOrEqual(notes[i].at + notes[i].dur));
  });

  it('goes on through the race, by all three birds, and rests while paused', async () => {
    const { a, ctx } = await engine();
    const c = new Cooing(a, mulberry32(2));
    for (let k = 0; k < 60 * 30; k++) {
      ctx.currentTime += DT;
      c.tick();
    }
    const n = a.log!.length;
    expect(n).toBeGreaterThan(9);
    expect(n).toBeLessThan(34);
    for (const who of Object.keys(CALLS)) expect(a.log).toContain(`coo-${who}`);
    for (let k = 0; k < 600; k++) {
      ctx.currentTime += DT;
      c.tick(true);
    }
    expect(a.log).toHaveLength(n);
  });

  it('is heard only on the track it belongs to', async () => {
    const { a, ctx } = await engine();
    ctx.currentTime = 1;
    const at = { x: 0, y: 0, z: 0 };
    new RaceAudio(a, getTrack('coastal').def.ambience).frame([], at, false);
    expect(a.log).toEqual([]);
    new RaceAudio(a, t.def.ambience).frame([], at, false);
    expect(a.log).toHaveLength(1);
  });

  it('is silent without a context', () => {
    const a = new AudioEngine(fakeFactory().factory);
    a.log = [];
    coo(a, 'pigeon');
    new Cooing(a).tick();
    expect(a.log).toEqual([]);
  });

  it('wings clap when birds near the player take off, not more than four times a second', async () => {
    const { a, ctx } = await engine();
    const ra = new RaceAudio(a);
    const l = { x: 0, y: 0, z: 0 };
    ra.wings([], l);
    ra.wings([{ x: 400, z: 0 }], l);
    expect(a.log).toEqual([]);
    for (let k = 0; k < 30; k++) {
      ctx.currentTime += DT;
      ra.wings([{ x: 10, z: 5 }], l);
    }
    expect(a.log).toEqual(['wings', 'wings']);
  });
});
