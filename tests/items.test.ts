import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/game/ai';
import {
  ITEM_KINDS,
  ItemSystem,
  ITEMS,
  racerAhead,
  type ItemKind,
  type ItemRacer,
} from '../src/game/items';
import { createKart, KART, stepKart, type KartState } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { getTrack } from '../src/tracks';
import { mulberry32 } from '../src/util/rng';

const track = getTrack('coastal');

function kartAt(s: number, d = 0): KartState {
  const p = track.pointAt(s, d);
  return createKart(track, p.x, p.z, p.yaw);
}

function racer(id: string, kart: KartState, extra: Partial<ItemRacer> = {}): ItemRacer {
  return { id, kart, distance: kart.s, use: false, finished: false, ...extra };
}

/** A kart sitting exactly on the first item box. */
function onBox(sys: ItemSystem): KartState {
  const b = sys.boxes[0];
  const pr = track.project(b.x, b.y, b.z);
  return kartAt(pr.s, pr.d);
}

describe('item boxes', () => {
  it('power-ups off: no boxes, nothing happens', () => {
    const sys = new ItemSystem(track, false);
    expect(sys.boxes).toHaveLength(0);
    expect(sys.step(SIM_DT, 0, [racer('a', kartAt(10), { use: true })])).toEqual([]);
  });

  it('places all item boxes from the track', () => {
    const sys = new ItemSystem(track, true);
    expect(sys.boxes).toHaveLength(track.itemBoxes().length);
  });

  it('picking up gives an item after the roulette, and the box respawns after 3 s', () => {
    const sys = new ItemSystem(track, true, mulberry32(1));
    const k = onBox(sys);
    const ev = sys.step(SIM_DT, 10, [racer('a', k)]);
    expect(ev[0]).toMatchObject({ type: 'pickup', racer: 'a' });
    expect(sys.holding('a')?.readyAt).toBeCloseTo(10 + ITEMS.rollTime);
    expect(sys.boxes[0].respawnAt).toBeCloseTo(10 + ITEMS.boxRespawn);
    // Gone for 3 s: driving through again gives nothing.
    sys.held.set('a', null);
    expect(sys.step(SIM_DT, 11, [racer('a', k)])).toEqual([]);
    expect(sys.step(SIM_DT, 13.1, [racer('a', k)])[0]?.type).toBe('pickup');
  });

  it('you hold one item at a time (a second box does not replace it)', () => {
    const sys = new ItemSystem(track, true, mulberry32(2));
    const k = onBox(sys);
    sys.step(SIM_DT, 0, [racer('a', k)]);
    const first = sys.holding('a');
    const ev = sys.step(SIM_DT, 5, [racer('a', k)]);
    // The box is taken (and reported, for online sync), but no new item.
    expect(ev).toEqual([{ type: 'box', racer: 'a', box: 0 }]);
    expect(sys.holding('a')).toBe(first);
    expect(sys.boxes[0].respawnAt).toBeCloseTo(5 + ITEMS.boxRespawn); // box still breaks
  });

  it('rolls each item with equal odds', () => {
    const sys = new ItemSystem(track, true, mulberry32(3));
    const counts = new Map<ItemKind, number>();
    for (let i = 0; i < 12000; i++) {
      const kind = sys.roll();
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    expect(counts.size).toBe(ITEM_KINDS.length);
    for (const c of counts.values()) expect(c / 12000).toBeCloseTo(1 / ITEM_KINDS.length, 1.7);
  });
});

describe('using items', () => {
  function holding(kind: 'turbo' | 'oil' | 'puck') {
    const sys = new ItemSystem(track, true);
    sys.held.set('a', { kind, readyAt: 0 });
    return sys;
  }

  it('cannot use during the roulette', () => {
    const sys = new ItemSystem(track, true);
    sys.held.set('a', { kind: 'turbo', readyAt: 5 });
    const k = kartAt(10);
    expect(sys.step(SIM_DT, 4, [racer('a', k, { use: true })])).toEqual([]);
    expect(k.boost).toBe(0);
  });

  it('turbo boosts the user', () => {
    const sys = holding('turbo');
    const k = kartAt(10);
    const ev = sys.step(SIM_DT, 1, [racer('a', k, { use: true })]);
    expect(ev).toContainEqual({ type: 'use', racer: 'a', kind: 'turbo' });
    expect(k.boost).toBeCloseTo(ITEMS.turboTime);
    expect(sys.holding('a')).toBeNull();
  });

  it('oil is dropped behind; the dropper is safe briefly; others spin out on it', () => {
    const sys = holding('oil');
    const a = kartAt(50);
    sys.step(SIM_DT, 1, [racer('a', a, { use: true })]);
    expect(sys.slicks).toHaveLength(1);
    const o = sys.slicks[0];
    expect(track.project(o.x, o.y, o.z).s).toBeLessThan(a.s);
    // Dropper sitting on it during grace: no hit.
    const onSlick = kartAt(track.project(o.x, o.y, o.z).s, track.project(o.x, o.y, o.z).d);
    expect(sys.step(SIM_DT, 1.2, [racer('a', onSlick)])).toEqual([]);
    const b = kartAt(track.project(o.x, o.y, o.z).s, track.project(o.x, o.y, o.z).d);
    const ev = sys.step(SIM_DT, 1.3, [racer('b', b)]);
    expect(ev).toContainEqual({ type: 'hit', racer: 'b', by: 'oil', owner: 'a', id: o.id });
    expect(b.spin).toBeGreaterThan(0);
    expect(sys.slicks).toHaveLength(0);
  });

  it('the homing puck targets the racer directly ahead, hits it, and spares others', () => {
    const sys = holding('puck');
    const me = racer('a', kartAt(100), { use: true });
    const near = racer('b', kartAt(160, 4));
    const far = racer('c', kartAt(260, -4));
    const behind = racer('d', kartAt(60));
    sys.step(SIM_DT, 1, [me, near, far, behind]);
    expect(sys.pucks[0].target).toBe('b');
    let hit;
    for (let i = 1; i < 4 / SIM_DT && !hit; i++) {
      hit = sys
        .step(SIM_DT, 1 + i * SIM_DT, [{ ...me, use: false }, near, far, behind])
        .find((e) => e.type === 'hit');
    }
    expect(hit).toMatchObject({ racer: 'b', by: 'puck', owner: 'a' });
    expect(near.kart.spin).toBeGreaterThan(0);
    expect(far.kart.spin).toBe(0);
    expect(me.kart.spin).toBe(0);
    expect(sys.pucks).toHaveLength(0);
  });

  it('a puck with nobody ahead flies along the track and expires', () => {
    const sys = holding('puck');
    sys.step(SIM_DT, 0, [racer('a', kartAt(100), { use: true })]);
    for (let t = 0; t < ITEMS.puckLifetime + 0.5; t += SIM_DT) {
      sys.step(SIM_DT, t, [racer('a', kartAt(100))]);
      for (const p of sys.pucks)
        expect(Math.abs(track.project(p.x, p.y, p.z).d)).toBeLessThan(track.wallOffset);
    }
    expect(sys.pucks).toHaveLength(0);
  });

  it('spun-out karts lose control and boost', () => {
    const sys = holding('puck');
    const target = racer('b', kartAt(120));
    target.kart.boost = 2;
    sys.step(SIM_DT, 0, [racer('a', kartAt(100), { use: true }), target]);
    for (let i = 0; i < 120 && target.kart.spin === 0; i++)
      sys.step(SIM_DT, i * SIM_DT, [racer('a', kartAt(100)), target]);
    expect(target.kart.boost).toBe(0);
    const yaw = target.kart.yaw;
    stepKart(
      target.kart,
      { throttle: 1, brake: 0, steer: 0, drift: false, item: false },
      track,
      SIM_DT,
    );
    expect(target.kart.yaw).not.toBeCloseTo(yaw, 2); // spinning
  });
});

describe('racerAhead', () => {
  it('picks the smallest positive gap and ignores finished racers', () => {
    const me = racer('a', kartAt(0), { distance: 100 });
    const list = [
      me,
      racer('b', kartAt(0), { distance: 300 }),
      racer('c', kartAt(0), { distance: 150 }),
      racer('d', kartAt(0), { distance: 120, finished: true }),
      racer('e', kartAt(0), { distance: 50 }),
    ];
    expect(racerAhead(me, list)?.id).toBe('c');
    expect(racerAhead(list[1], list)).toBeNull();
  });
});

describe('AI and items', () => {
  it('fires a puck when someone is ahead and a turbo on a straight', () => {
    const k = kartAt(20);
    const ai = new AiDriver(track, 'hard', 1);
    let fired = false;
    for (let i = 0; i < 60 && !fired; i++) {
      fired = ai.drive(k, SIM_DT, {
        karts: [k],
        item: { kind: 'puck', ready: true },
        gapAhead: 40,
      }).item;
    }
    expect(fired).toBe(true);
    const ai2 = new AiDriver(track, 'hard', 1);
    let turbo = false;
    for (let i = 0; i < 60 && !turbo; i++) {
      turbo = ai2.drive(k, SIM_DT, { karts: [k], item: { kind: 'turbo', ready: true } }).item;
    }
    expect(turbo).toBe(true);
  });

  it('waits its reaction time and presses only once', () => {
    const k = kartAt(20);
    const ai = new AiDriver(track, 'easy', 1);
    const presses: boolean[] = [];
    for (let i = 0; i < 3 / SIM_DT; i++) {
      const input = ai.drive(k, SIM_DT, {
        karts: [k],
        item: { kind: 'puck', ready: true },
        gapAhead: 40,
      });
      presses.push(input.item);
      stepKart(k, input, track, SIM_DT); // keep moving so the bot isn't "stuck"
    }
    const first = presses.indexOf(true);
    expect(first * SIM_DT).toBeGreaterThanOrEqual(1.1);
    expect(presses[first + 1]).toBe(false);
  });

  it('steers around an oil slick in its path', () => {
    const k = kartAt(60);
    k.vx = Math.sin(k.yaw) * 18;
    k.vz = Math.cos(k.yaw) * 18;
    const slickAt = track.pointAt(120, k.d);
    const ai = new AiDriver(track, 'hard', 4);
    let minDist = Infinity;
    for (let i = 0; i < 4 / SIM_DT; i++) {
      stepKart(k, ai.drive(k, SIM_DT, { karts: [k], hazards: [slickAt] }), track, SIM_DT);
      minDist = Math.min(minDist, Math.hypot(k.x - slickAt.x, k.z - slickAt.z));
    }
    expect(minDist).toBeGreaterThan(ITEMS.oilRadius);
    expect(k.s).toBeGreaterThan(130);
    void KART;
  });
});

describe('ItemSystem online', () => {
  it('remote racers are not simulated here: no pick-ups, uses or hits for them', () => {
    const sys = new ItemSystem(track, true, mulberry32(2));
    const remote = racer('r', onBox(sys), { local: false });
    expect(sys.step(SIM_DT, 0, [remote])).toEqual([]);
    expect(sys.holding('r')).toBeNull();
    expect(sys.boxes[0].respawnAt).toBe(0);
  });

  it('applies what the other device reports, with matching ids', () => {
    const b = new ItemSystem(track, true, mulberry32(1), 1_000_000);
    expect(b.applyRemote({ type: 'pickup', racer: 'x', box: 2, kind: 'oil' }, 5)).toEqual([
      { type: 'pickup', racer: 'x', kind: 'oil', box: 2 },
    ]);
    expect(b.boxes[2].respawnAt).toBeCloseTo(5 + ITEMS.boxRespawn);
    expect(b.holding('x')!.kind).toBe('oil');
    b.applyRemote({ type: 'pickup', racer: 'y', box: 3, kind: null }, 5);
    expect(b.holding('y')).toBeNull();
    expect(b.boxes[3].respawnAt).toBeGreaterThan(5);

    b.applyRemote(
      { type: 'use', racer: 'x', kind: 'oil', id: 7, x: 1, y: 0, z: 2, target: null },
      6,
    );
    expect(b.holding('x')).toBeNull();
    expect(b.slicks.map((o) => o.id)).toEqual([7]);
    const p0 = track.pointAt(100, 0);
    b.applyRemote(
      { type: 'use', racer: 'x', kind: 'puck', id: 8, x: p0.x, y: p0.y, z: p0.z, target: 'z' },
      6,
    );
    expect(b.pucks[0]).toMatchObject({ id: 8, owner: 'x', target: 'z' });
    expect(b.pucks[0].s).toBeCloseTo(102, 0);

    expect(b.applyRemote({ type: 'hit', racer: 'z', by: 'oil', owner: 'x', id: 7 }, 7)).toEqual([
      { type: 'hit', racer: 'z', by: 'oil', owner: 'x' },
    ]);
    expect(b.slicks).toEqual([]);
  });

  it('numbers slicks and pucks in each device’s own range', () => {
    const sys = new ItemSystem(track, true, mulberry32(3), 1_000_000);
    const k = kartAt(200, 0);
    sys.held.set('g', { kind: 'oil', readyAt: 0 });
    const ev = sys.step(SIM_DT, 1, [racer('g', k, { use: true })]);
    expect(ev[0]).toMatchObject({ type: 'use', kind: 'oil', id: 1_000_001 });
  });
});
