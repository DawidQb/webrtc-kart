import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/game/ai';
import { createKart, KART, NO_INPUT, speedOf, stepKart } from '../src/game/kart-physics';
import { createProgress, updateProgress } from '../src/game/race';
import { getTrack } from '../src/tracks';
import { fragmentOf } from '../src/tracks/paintings/brush';
import {
  CHANGE,
  Night,
  SCREAM,
  swell,
  SWELL,
  swellWeight,
  TOLL,
} from '../src/tracks/paintings/night';
import {
  GATE,
  HALLS,
  inside,
  isHall,
  ROOM_IDS,
  roomAt,
  roomsOf,
  SWAP,
} from '../src/tracks/paintings/rooms';
import { buildPaintingsScenery } from '../src/tracks/paintings/scenery';
import { laneTable } from '../src/tracks/soup';
import { worldOf } from '../src/tracks/world';

const track = getTrack('paintings');
const L = track.length;
const rooms = roomsOf(track);
const room = (id: (typeof ROOM_IDS)[number]) => rooms.find((r) => r.id === id)!;

describe('Living Paintings: the museum', () => {
  it('leads through eight pictures and four halls, and back to the start', () => {
    expect(rooms.map((r) => r.id)).toEqual([...ROOM_IDS]);
    expect(rooms.filter((r) => !isHall(r.id))).toHaveLength(8);
    expect(HALLS).toHaveLength(4);
    expect(rooms.reduce((n, r) => n + r.length, 0)).toBeCloseTo(L, 3);
    // Every picture lasts long enough to be seen.
    for (const r of rooms) expect(r.length, r.id).toBeGreaterThan(isHall(r.id) ? 55 : 150);
    expect(roomAt(track, 0).room.id).toBe('hall');
    expect(roomAt(track, room('wave').from + 5)).toMatchObject({ room: { id: 'wave' } });
  });

  it('keeps the whole road of a room inside it, and stands no room in another', () => {
    for (const r of rooms) {
      for (let s = 1; s < r.length; s += 3)
        for (const d of [-track.wallOffset, 0, track.wallOffset]) {
          const p = track.pointAt(r.from + s, d);
          expect(inside(r, p.x, p.z), `${r.id} at ${s}, ${d}`).toBe(true);
        }
      const [xs, zs] = [0, 1].map((i) => r.outline.map((p) => p[i]));
      for (let x = Math.min(...xs); x < Math.max(...xs); x += 3)
        for (let z = Math.min(...zs); z < Math.max(...zs); z += 3) {
          if (!inside(r, x, z, 0.2)) continue;
          for (const q of rooms)
            if (q !== r && inside(q, x, z, 0.2)) expect.fail(`${r.id} and ${q.id} at ${x}, ${z}`);
        }
    }
  });

  it('has frames wide and high enough, square across a straight piece of road', () => {
    expect(GATE.half).toBeGreaterThan(track.wallOffset + 0.5);
    for (const r of rooms) {
      const here = track.project(track.pointAt(r.from).x, 0, track.pointAt(r.from).z);
      expect(Math.abs(here.centerY), r.id).toBeLessThan(0.1);
      const [a, b] = [-9, 9].map((s) => track.pointAt(r.from + s).yaw);
      expect(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), r.id).toBeLessThan(0.12);
    }
  });

  it('gives each picture the sky of another at midnight, and every sky once', () => {
    const pictures = ROOM_IDS.filter((id) => !isHall(id));
    expect(Object.keys(SWAP).sort()).toEqual([...pictures].sort());
    expect(Object.values(SWAP).sort()).toEqual([...pictures].sort());
    for (const id of pictures) {
      expect(SWAP[id]).not.toBe(id);
      const code = fragmentOf(id);
      for (const name of [`sky_${id}`, `ground_${id}`, `brush_${id}`, `sky_${SWAP[id]}`])
        expect(code, name).toContain(`vec3 ${name}(`);
    }
  });
});

describe('Living Paintings: the scenery', () => {
  const g = new THREE.Group();
  const view = buildPaintingsScenery(track, g, []);
  view.update(0);

  it('has nothing on the road, by day or at midnight', () => {
    const near = laneTable([track], 40);
    const blocks = (x: number, y: number, z: number) => {
      const { d, lane, i } = near(x, z);
      if (!lane || d > track.wallOffset - 0.15) return false;
      const h = y - lane.py[i];
      return h > 0.2 && h < 4.5;
    };
    const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
    let seen = 0;
    const night = new Night(track);
    night.advance(100, 0.7);
    // Things that move are looked at a few times.
    for (const [t, r] of [101, 103.3, 106, 111.7].flatMap((q) =>
      rooms.map((r) => [q, r] as const),
    )) {
      view.update(t, [track.pointAt(r.from + 9)], night, t);
      const part = g.getObjectByName(r.id)!;
      expect(part.visible).toBe(true);
      g.updateMatrixWorld(true);
      part.traverse((o) => {
        const m = o as THREE.Mesh;
        const still = m.parent === part && !['mover', 'guest'].includes(m.name);
        if (!m.isMesh || ['ground', 'walls', 'road', 'canvas'].includes(m.name)) return;
        if (still && t > 101) return;
        const pos = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry).getAttribute(
          'position',
        );
        for (let i = 0; i < pos.count; i += 3) {
          a.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          b.fromBufferAttribute(pos, i + 1).applyMatrix4(m.matrixWorld);
          c.fromBufferAttribute(pos, i + 2).applyMatrix4(m.matrixWorld);
          seen++;
          // The road is nowhere higher than 6 m.
          if (Math.min(a.y, b.y, c.y) > 11) continue;
          const size = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
          if (near(a.x, a.z).d > track.wallOffset + size) continue;
          const n = Math.ceil(size / 1.5);
          for (let u = 0; u <= n; u++)
            for (let w = 0; u + w <= n; w++) {
              p.copy(a).multiplyScalar(n - u - w);
              p.addScaledVector(b, u).addScaledVector(c, w).divideScalar(n);
              if (blocks(p.x, p.y, p.z)) {
                const { into } = roomAt(track, track.project(p.x, 0, p.z).s);
                expect.fail(`${m.name} in ${r.id} at ${into.toFixed(0)}: ${p.toArray()}`);
              }
            }
        }
      });
    }
    expect(seen).toBeGreaterThan(100000);
  }, 30_000);

  it('draws only the rooms one could see into, and guests only from midnight on', () => {
    view.update(0, [track.pointAt(0)]);
    const on = () => rooms.filter((r) => g.getObjectByName(r.id)!.visible).map((r) => r.id);
    expect(on()).toEqual(['hall', 'starry', 'wave', 'leonardo', 'mondrian']);
    const guests = () => {
      let n = 0;
      g.traverse((o) => void (o.name.startsWith('guest') && o.visible && n++));
      return n;
    };
    const night = new Night(track);
    night.advance(50, 0.3);
    view.update(50, undefined, night, 50);
    const before = guests();
    night.advance(90, 0.67);
    view.update(91, undefined, night, 91);
    expect(guests()).toBeGreaterThan(before);
    // Another race: they are gone again.
    night.reset();
    view.update(0, undefined, night, 0);
    expect(guests()).toBe(before);
  });
});

describe('Living Paintings: midnight', () => {
  it('strikes twelve once, when the first of the people begins the last lap', () => {
    const night = worldOf(track) as Night;
    expect(night).toBeInstanceOf(Night);
    expect(night.laps).toBe(3);
    const heard: Record<string, number> = {};
    for (let t = 1 / 30, before = 0; t * 24 < 3 * L; before = t, t += 1 / 30) {
      night.advance(t, (t * 24) / L / 3);
      if (t * 24 < 2 * L - 1) {
        expect(night.struck).toBeNull();
        expect(night.mixed()).toBe(0);
        expect(night.minutes()).toBeLessThan(0);
      }
      for (const n of night.noises(before)) heard[n.sound] = (heard[n.sound] ?? 0) + 1;
    }
    expect(night.struck! * 24).toBeCloseTo(2 * L, -1);
    expect(heard.toll).toBe(TOLL.count);
    // Twelve frames on each lap, but for the one that lies before the start line.
    expect(heard.gate).toBeGreaterThanOrEqual(35);
    expect(heard.gate).toBeLessThanOrEqual(36);
    expect(heard.scream).toBeGreaterThan(30);
    night.advance(night.struck! + CHANGE, 1);
    expect(night.mixed()).toBe(1);
    expect(night.news).toBeNull();
  });

  it('waits for the people, not for a bot in the lead; and comes in a race of one lap too', () => {
    const night = new Night(track);
    night.advance(100, 0.9, 0.3);
    expect(night.struck).toBeNull();
    night.advance(101, 0.9, 0.67);
    expect(night.news).toBe('museum.midnight');
    night.reset();
    expect(night.struck).toBeNull();
    const short = new Night(track, 1);
    short.advance(10, 0.4);
    expect(short.struck).toBeNull();
    short.advance(20, 0.51);
    expect(short.struck).toBe(20);
  });
});

describe('Living Paintings: the race', () => {
  it('rises and falls with the swell on the wave only, and not at its frames', () => {
    const night = new Night(track);
    night.advance(7, 0.1);
    let most = 0;
    for (let s = 0; s < L; s += 2) {
      const p = track.projectionAt(s);
      const { room: r, into } = roomAt(track, s);
      if (r.id !== 'wave') expect(night.lift(p)).toBe(0);
      else {
        most = Math.max(most, Math.abs(night.lift(p)));
        if (Math.min(into, r.length - into) < 1) expect(Math.abs(night.lift(p))).toBeLessThan(0.01);
      }
    }
    expect(most).toBeGreaterThan(0.3);
    expect(swellWeight(room('wave'), 90)).toBe(1);
    expect(Math.abs(swell(10, 20, 3))).toBeLessThan(1.36);
    expect(SWELL.midnight).toBeGreaterThan(SWELL.calm);
  });

  it('is shoved away from the figure on the bridge when the scream goes by, harder at midnight', () => {
    const shove = (midnight: boolean) => {
      const night = new Night(track);
      const at = track.pointAt(room('scream').from + SCREAM.into, 2);
      const k = createKart(track, at.x, at.z, at.yaw, at.y);
      let strongest = 0;
      for (let t = 11; t < 11 + SCREAM.period; t += 1 / 60) {
        night.advance(t, midnight ? 0.7 : 0.4);
        const push = night.push(track.project(k.x, k.y, k.z));
        if (push) {
          // Away from the left, where the figure stands.
          expect(push.x * Math.cos(at.yaw) - push.z * Math.sin(at.yaw)).toBeLessThan(0);
          strongest = Math.max(strongest, Math.hypot(push.x, push.z));
        }
        stepKart(k, { ...NO_INPUT }, track, 1 / 60, night);
      }
      expect(Math.abs(track.project(k.x, k.y, k.z).d)).toBeLessThan(track.halfWidth);
      return strongest;
    };
    const calm = shove(false);
    expect(calm).toBeGreaterThan(5);
    expect(shove(true)).toBeGreaterThan(calm * 1.4);
  });

  it.each(['easy', 'normal', 'hard'] as const)('is driven by a %s bot to the end', (difficulty) => {
    const night = new Night(track);
    const slot = track.gridSlot(1);
    const k = createKart(track, slot.x, slot.z, slot.yaw, slot.y);
    const pr = createProgress();
    const ai = new AiDriver(track, difficulty, 4);
    let [time, slow] = [0, 0];
    while (!pr.finished && time < 420) {
      time += 1 / 60;
      night.advance(time, Math.max(0, pr.distance) / (3 * L));
      stepKart(k, ai.drive(k, 1 / 60, { karts: [], cond: night }), track, 1 / 60, night);
      if (time > 4 && speedOf(k) < 6) slow++;
      updateProgress(pr, track, k.s, time, 3);
    }
    expect(pr.finished).toBe(true);
    expect(slow).toBe(0);
    // Three laps of a minute and a bit.
    expect(time / 3).toBeGreaterThan(L / KART.boostMaxSpeed);
    expect(time / 3).toBeLessThan(110);
  });
});
