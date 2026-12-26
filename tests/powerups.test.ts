import { describe, expect, it } from 'vitest';
import { AiDriver, type AiContext } from '../src/game/ai';
import {
  ItemRoad,
  ItemSystem,
  ITEMS,
  type ItemEvent,
  type ItemKind,
  type ItemRacer,
} from '../src/game/items';
import { createKart, KART, NO_INPUT, stepKart, type KartState } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { carryProgress, createProgress, updateProgress } from '../src/game/race';
import { getTrack } from '../src/tracks';
import { mulberry32 } from '../src/util/rng';

const track = getTrack('coastal');

/** A long straight of the track, without boxes on it. */
const S0 = 10;

function kartAt(s: number, d = 0, speed = 0): KartState {
  const p = track.pointAt(s, d);
  const k = createKart(track, p.x, p.z, p.yaw);
  k.vx = Math.sin(k.yaw) * speed;
  k.vz = Math.cos(k.yaw) * speed;
  return k;
}

/** A small race: what `drive` leaves out stands still. */
class Scene {
  readonly sys = new ItemSystem(track, true, mulberry32(5));
  readonly road = new ItemRoad(() => this.sys, null);
  readonly racers: ItemRacer[] = [];
  now = 10;
  events: ItemEvent[] = [];

  constructor() {
    for (const b of this.sys.boxes) b.respawnAt = Infinity;
  }
  add(id: string, s: number, d = 0, extra: Partial<ItemRacer> = {}): ItemRacer {
    const kart = kartAt(s, d);
    const r = { id, kart, distance: s, use: false, finished: false, ...extra };
    this.racers.push(r);
    return r;
  }
  give(id: string, kind: ItemKind, left?: number) {
    this.sys.held.set(id, { kind, readyAt: 0, left });
  }
  step(use: string | null = null): ItemEvent[] {
    this.now += SIM_DT;
    for (const r of this.racers) {
      r.use = r.id === use;
      r.distance = r.kart.s;
    }
    const ev = this.sys.step(SIM_DT, this.now, this.racers);
    this.events.push(...ev);
    return ev;
  }
  run(seconds: number, each?: () => void) {
    for (let i = 0; i < seconds / SIM_DT; i++) {
      each?.();
      this.step();
    }
  }
  drive(r: ItemRacer, throttle = 1) {
    const ev = stepKart(r.kart, { ...NO_INPUT, throttle }, track, SIM_DT, this.road);
    r.bumped = ev.some((e) => e.type === 'wall');
  }
  of(type: ItemEvent['type']) {
    return this.events.filter((e) => e.type === type);
  }
}

describe('bubble', () => {
  it('stops one hit, bursts and pushes the karts around away', () => {
    const w = new Scene();
    const me = w.add('me', 60);
    const near = w.add('near', 60, 3);
    const far = w.add('far', 80);
    w.give('me', 'bubble');
    w.step('me');
    expect(w.sys.effects('me').bubble).toBeCloseTo(w.now + ITEMS.bubbleTime);
    const slick = { ...me.kart, id: 9, owner: 'far', droppedAt: 0 };
    w.sys.slicks.push(slick);
    w.step();
    expect(w.of('block')).toEqual([{ type: 'block', racer: 'me', by: 'oil', owner: 'far', id: 9 }]);
    expect(me.kart.spin).toBe(0);
    expect(w.sys.slicks).toHaveLength(0);
    expect(Math.hypot(near.kart.vx, near.kart.vz)).toBeCloseTo(ITEMS.burstPush);
    expect(Math.hypot(far.kart.vx, far.kart.vz)).toBe(0);
    // Only one hit.
    w.sys.slicks.push({ ...slick, id: 10 });
    w.step();
    expect(me.kart.spin).toBeGreaterThan(0);
  });

  it('is gone after six seconds', () => {
    const w = new Scene();
    const me = w.add('me', 60);
    w.give('me', 'bubble');
    w.step('me');
    w.run(ITEMS.bubbleTime + 0.1);
    w.sys.slicks.push({ ...me.kart, id: 9, owner: 'x', droppedAt: w.now });
    w.step();
    expect(w.of('hit')).toHaveLength(1);
  });
});

describe('safe after a hit', () => {
  it('nothing hits a kart for two seconds after its spin', () => {
    const w = new Scene();
    const me = w.add('me', 60);
    const slick = () =>
      w.sys.slicks.push({ ...me.kart, id: 100 + w.sys.slicks.length, owner: 'x', droppedAt: 0 });
    slick();
    w.step();
    expect(w.of('hit')).toHaveLength(1);
    slick();
    w.run(ITEMS.oilSpin + ITEMS.shieldTime - 0.1);
    expect(w.of('hit')).toHaveLength(1);
    // The slick is still there for the others, and later for this one.
    expect(w.sys.slicks).toHaveLength(1);
    w.run(0.3);
    expect(w.of('hit')).toHaveLength(2);
  });

  it('a puck is spent on a safe kart', () => {
    const w = new Scene();
    const me = w.add('me', 60);
    w.add('foe', 30);
    w.sys.slicks.push({ ...me.kart, id: 9, owner: 'x', droppedAt: 0 });
    w.step();
    w.give('foe', 'puck');
    w.step('foe');
    w.run(1.5);
    expect(w.of('hit')).toHaveLength(1);
    expect(w.sys.pucks).toHaveLength(0);
  });
});

describe('puck warning', () => {
  it('only the target is warned, the more the nearer it comes', () => {
    const w = new Scene();
    w.add('me', 100);
    w.add('foe', 20);
    w.add('last', 5);
    w.give('foe', 'puck');
    expect(w.sys.threat('me', w.now)).toBeNull();
    w.step('foe');
    const near: number[] = [];
    while (w.sys.pucks.length && w.now < 20) {
      const t = w.sys.threat('me', w.now);
      if (t) {
        expect(t.kind).toBe('puck');
        near.push(t.near);
      }
      expect(w.sys.threat('last', w.now)).toBeNull();
      w.step();
    }
    expect(near.length).toBeGreaterThan(60);
    expect(near[0]).toBeLessThan(0.45);
    expect(near.at(-1)).toBeGreaterThan(0.95);
    expect(near.every((n, i) => i === 0 || n >= near[i - 1] - 0.02)).toBe(true);
    expect(w.sys.threat('me', w.now)).toBeNull();
  });
});

describe('oil', () => {
  it('a tap drops it behind, a long press throws it ahead', () => {
    for (const long of [false, true]) {
      const w = new Scene();
      const me = w.add('me', 60, 0, { hold: false });
      w.give('me', 'oil');
      me.hold = true;
      w.step('me');
      expect(w.sys.slicks).toHaveLength(0); // still open which
      for (let i = 0; i < 0.3 / SIM_DT; i++) {
        me.hold = long;
        w.step();
      }
      expect(w.sys.slicks).toHaveLength(1);
      const o = w.sys.slicks[0];
      const gap = track.deltaS(track.project(o.x, o.y, o.z).s, me.kart.s);
      if (long) expect(gap).toBeCloseTo(14, 0);
      else expect(gap).toBeLessThan(-2);
      expect(!!o.from).toBe(long);
    }
  });

  it('thrown oil catches whom it lands on, not in the air and not the thrower', () => {
    const w = new Scene();
    const me = w.add('me', 60, 0, { hold: true });
    const foe = w.add('foe', 74);
    w.give('me', 'oil');
    w.step('me');
    w.run(0.3);
    expect(w.sys.slicks).toHaveLength(1);
    expect(foe.kart.spin).toBe(0);
    w.run(0.5);
    expect(w.of('hit')).toMatchObject([{ racer: 'foe', by: 'oil', owner: 'me' }]);
    expect(me.kart.spin).toBe(0);
  });
});

describe('hook', () => {
  function hooked(steer?: (t: number) => number) {
    const w = new Scene();
    const me = w.add('me', S0);
    const foe = w.add('foe', S0 + 40);
    for (const r of [me, foe]) {
      r.kart.vx = Math.sin(r.kart.yaw) * KART.maxSpeed;
      r.kart.vz = Math.cos(r.kart.yaw) * KART.maxSpeed;
    }
    w.give('me', 'hook');
    w.step('me');
    const start = w.now;
    let most = 0;
    let least = 99;
    for (let i = 0; i < 2 / SIM_DT; i++) {
      foe.steer = steer?.(w.now - start) ?? 0;
      w.drive(me);
      w.drive(foe);
      w.step();
      most = Math.max(most, Math.hypot(me.kart.vx, me.kart.vz));
      least = Math.min(least, Math.hypot(foe.kart.vx, foe.kart.vz));
    }
    return { w, gap: track.deltaS(foe.kart.s, me.kart.s), most, least };
  }

  it('pulls the two together', () => {
    const { w, gap, most, least } = hooked();
    expect(gap).toBeLessThan(28);
    expect(most).toBeGreaterThan(KART.maxSpeed + 4);
    expect(least).toBeLessThan(KART.maxSpeed - 2);
    expect(w.of('block')).toHaveLength(0);
  });

  it('is shaken off by steering from side to side, but not by a corner', () => {
    const wild = hooked((t) => (Math.floor(t / 0.25) % 2 ? 1 : -1));
    expect(wild.w.of('block')).toMatchObject([{ racer: 'foe', by: 'hook', owner: 'me' }]);
    expect(wild.gap).toBeGreaterThan(hooked().gap + 5);
    expect(hooked(() => 1).w.of('block')).toHaveLength(0);
  });

  it('a bubble stops it, and out of reach it gives a little push', () => {
    const w = new Scene();
    w.add('me', S0);
    w.add('foe', S0 + 30);
    w.give('foe', 'bubble');
    w.step('foe');
    w.give('me', 'hook');
    w.step('me');
    w.step();
    expect(w.of('block')).toMatchObject([{ racer: 'foe', by: 'hook' }]);
    expect(w.sys.hooks).toHaveLength(0);

    const v = new Scene();
    const alone = v.add('me', S0);
    v.give('me', 'hook');
    v.step('me');
    expect(v.sys.hooks).toHaveLength(0);
    expect(alone.kart.boost).toBeGreaterThan(0.5);
  });
});

describe('spring', () => {
  function jump(bump: boolean) {
    const w = new Scene();
    const me = w.add('me', S0);
    me.kart.vx = Math.sin(me.kart.yaw) * 20;
    me.kart.vz = Math.cos(me.kart.yaw) * 20;
    const o = track.pointAt(S0 + 9, 0);
    w.sys.slicks.push({ ...o, id: 9, owner: 'x', droppedAt: 0 });
    w.give('me', 'spring');
    w.step('me');
    let high = 0;
    for (let i = 0; i < 1.3 / SIM_DT; i++) {
      w.drive(me);
      if (bump && i === 20) me.bumped = true;
      w.step();
      high = Math.max(
        high,
        me.kart.y - track.groundHeight(track.project(me.kart.x, me.kart.y, me.kart.z)),
      );
    }
    return { w, me, high };
  }

  it('leaps over oil and karts, with a boost after a clean landing', () => {
    const { w, me, high } = jump(false);
    expect(high).toBeGreaterThan(2);
    expect(high).toBeLessThan(3.2);
    expect(w.of('hit')).toHaveLength(0);
    expect(w.sys.slicks).toHaveLength(1);
    expect(w.of('bounce')).toHaveLength(1);
    expect(me.kart.onGround).toBe(true);
    expect(w.sys.untouchable('me', w.now)).toBe(false);
  });

  it('no boost after bumping into something on the way', () => {
    expect(jump(true).w.of('bounce')).toHaveLength(0);
  });

  it('a puck passes below', () => {
    const w = new Scene();
    const me = w.add('me', 60);
    w.add('foe', 30);
    w.give('foe', 'puck');
    w.step('foe');
    w.run(0.45);
    w.give('me', 'spring');
    w.step('me');
    w.run(0.8, () => w.drive(me, 0));
    expect(w.of('hit')).toHaveLength(0);
    expect(track.deltaS(w.sys.pucks[0].s, me.kart.s)).toBeGreaterThan(5);
  });
});

describe('magnet', () => {
  it('takes boxes from right across the road', () => {
    const w = new Scene();
    const b = w.sys.boxes[0];
    const pr = track.project(b.x, b.y, b.z);
    const side = pr.d > 0 ? -1 : 1;
    w.add('me', pr.s, pr.d + side * 7);
    b.respawnAt = 0;
    w.step();
    expect(w.of('pickup')).toHaveLength(0);
    w.give('me', 'magnet');
    w.step('me');
    w.step();
    expect(w.of('pickup')).toHaveLength(1);
    expect(w.sys.holding('me')).not.toBeNull();
    // With an item in hand it leaves them alone.
    b.respawnAt = 0;
    w.step();
    expect(w.of('box')).toHaveLength(0);
  });

  it('draws a kart along behind another one', () => {
    const w = new Scene();
    const me = w.add('me', S0);
    w.add('foe', S0 + 15);
    w.step();
    expect(me.kart.tow).toBe(0);
    w.give('me', 'magnet');
    w.step('me');
    expect(me.kart.tow).toBe(ITEMS.draftPull);
    w.run(ITEMS.magnetTime);
    expect(me.kart.tow).toBe(0);
  });
});

describe('boomerang', () => {
  it('hits on its way out and again on its way back, and can be thrown again', () => {
    const w = new Scene();
    w.add('me', S0);
    const foe = w.add('foe', S0 + 25);
    w.give('me', 'boomerang');
    w.step('me');
    // The second time only because the kart isn't safe any more.
    w.run(1, () => {
      if (w.of('hit').length === 1) (w.sys as unknown as { fx: Map<string, object> }).fx.clear();
    });
    expect(w.of('hit')).toHaveLength(1);
    foe.kart.spin = 0;
    w.run(2);
    expect(w.of('hit')).toHaveLength(2);
    expect(w.of('hit')).toMatchObject([{ by: 'boomerang' }, { by: 'boomerang', owner: 'me' }]);
    expect(w.of('catch')).toMatchObject([{ racer: 'me', left: 1 }]);
    expect(w.sys.holding('me')).toMatchObject({ kind: 'boomerang', left: 1 });
  });

  it('three throws at most, and none is caught with full hands', () => {
    const w = new Scene();
    w.add('me', S0);
    w.give('me', 'boomerang');
    let throws = 0;
    while (w.sys.holding('me') && throws < 10) {
      w.step('me');
      throws++;
      w.run(3.5);
    }
    expect(throws).toBe(1 + ITEMS.boomerangCatches);

    w.give('me', 'boomerang');
    w.step('me');
    w.give('me', 'turbo');
    w.run(3.5);
    expect(w.sys.holding('me')?.kind).toBe('turbo');
    expect(w.sys.boomerangs).toHaveLength(0);
  });
});

describe('ghost', () => {
  it('nothing touches it, and it can do nothing to the others', () => {
    const w = new Scene();
    const me = w.add('me', 60);
    w.add('foe', 30);
    w.give('me', 'ghost');
    w.step('me');
    w.sys.slicks.push({ ...me.kart, id: 9, owner: 'x', droppedAt: 0 });
    w.give('foe', 'puck');
    w.step('foe');
    w.give('me', 'oil');
    w.step('me');
    expect(w.sys.holding('me')?.kind).toBe('oil');
    w.run(1.5);
    expect(w.of('hit')).toHaveLength(0);
    expect(w.sys.pucks[0].target).toBeNull();
    // But it may run.
    w.give('me', 'turbo');
    w.step('me');
    expect(me.kart.boost).toBeGreaterThan(0);
    w.run(ITEMS.ghostTime);
    expect(w.of('hit')).toHaveLength(1); // the slick it stands on
  });
});

describe('decoy', () => {
  it('lies behind and spins out whoever takes it for a box', () => {
    const w = new Scene();
    const me = w.add('me', 60);
    w.give('me', 'decoy');
    w.step('me');
    const o = w.sys.decoys[0];
    expect(track.deltaS(track.project(o.x, o.y, o.z).s, me.kart.s)).toBeLessThan(-2.5);
    expect(w.of('hit')).toHaveLength(0);
    w.add('foe', 60 - 3.2);
    w.step();
    expect(w.of('hit')).toMatchObject([{ racer: 'foe', by: 'decoy', owner: 'me' }]);
    expect(w.sys.holding('foe')).toBeNull();
    expect(w.sys.decoys).toHaveLength(0);
  });
});

describe('swap', () => {
  it('after a second of warning the two change places, speed and all', () => {
    const w = new Scene();
    const me = w.add('me', 30);
    const foe = w.add('foe', 90, 2);
    foe.kart.vx = 11;
    w.give('me', 'swap');
    w.step('me');
    expect(w.sys.threat('foe', w.now)?.kind).toBe('swap');
    w.run(0.9);
    expect(me.kart.s).toBeCloseTo(30, 0);
    const [a, b] = [{ ...me.kart }, { ...foe.kart }];
    w.run(0.2);
    expect(w.of('swap')).toMatchObject([{ racer: 'foe', owner: 'me', x: b.x, z: b.z }]);
    expect(me.kart).toMatchObject({ x: b.x, z: b.z, vx: 11, yaw: b.yaw });
    expect(me.kart.s).toBeCloseTo(90, 0);
    expect(foe.kart).toMatchObject({ x: a.x, z: a.z, vx: 0, yaw: a.yaw });
  });

  it('a bubble or having overtaken already prevents it', () => {
    const w = new Scene();
    const me = w.add('me', 30);
    w.add('foe', 90);
    w.give('foe', 'bubble');
    w.step('foe');
    w.give('me', 'swap');
    w.step('me');
    w.run(1.2);
    expect(w.of('swap')).toHaveLength(0);
    expect(w.of('block')).toMatchObject([{ racer: 'foe', by: 'swap' }]);
    expect(me.kart.s).toBeCloseTo(30, 0);
  });

  it('laps go with the karts, over the start line either way', () => {
    const [before, after] = [track.length - 20, 25];
    const drive = (from: number, to: number) => {
      const p = createProgress();
      for (let s = from; s < to; s += 2) updateProgress(p, track, s % track.length, s / 20, 3);
      return p;
    };
    const rear = drive(0, before);
    const front = drive(0, track.length + after);
    expect([rear.lap, front.lap]).toEqual([1, 2]);
    const ev = carryProgress(rear, track, before, after, 60, 3);
    carryProgress(front, track, after, before, 60, 3);
    expect(rear.lap).toBe(2);
    expect(ev.some((e) => e.type === 'lap')).toBe(true);
    // The other one crosses the line again, once.
    const again = carryProgress(front, track, before, after, 65, 3);
    expect(front.lap).toBe(2);
    expect(again.filter((e) => e.type === 'lap').length).toBeLessThanOrEqual(1);
    expect(front.lap).toBe(rear.lap);
  });
});

describe('ramp', () => {
  it('stands ahead on the road, and whoever drives up it flies', () => {
    const w = new Scene();
    const me = w.add('me', S0);
    w.give('me', 'ramp');
    w.step('me');
    const r = w.sys.ramps[0];
    expect(track.deltaS(r.s, me.kart.s)).toBeCloseTo(ITEMS.rampAhead, 0);
    let high = 0;
    for (let i = 0; i < 4 / SIM_DT; i++) {
      w.drive(me);
      w.step();
      const pr = track.project(me.kart.x, me.kart.y, me.kart.z);
      high = Math.max(high, me.kart.y - track.groundHeight(pr));
    }
    expect(high).toBeGreaterThan(1.8);
    expect(high).toBeLessThan(5);
    expect(me.kart.onGround).toBe(true);
    w.run(ITEMS.rampLifetime);
    expect(w.sys.ramps).toHaveLength(0);
  });

  it('driving into it from the side or from behind throws nobody into the sky', () => {
    for (const [s, turn, d] of [
      [ITEMS.rampAhead + 2.5, Math.PI / 2, -5],
      [ITEMS.rampAhead + 25, Math.PI, 0],
    ]) {
      const w = new Scene();
      w.add('me', S0);
      w.give('me', 'ramp');
      w.step('me');
      const foe = w.add('foe', S0 + s, d);
      foe.kart.yaw += turn;
      let high = 0;
      for (let i = 0; i < 2.5 / SIM_DT; i++) {
        w.drive(foe);
        w.step();
        const pr = track.project(foe.kart.x, foe.kart.y, foe.kart.z);
        high = Math.max(high, foe.kart.y - track.groundHeight(pr));
      }
      expect(high).toBeLessThan(5.5);
    }
  });
});

describe('bots', () => {
  const ctx = (item: ItemKind, extra: Partial<AiContext> = {}): AiContext => ({
    karts: [],
    item: { kind: item, ready: true },
    gapAhead: null,
    gapBehind: null,
    hazards: [],
    ...extra,
  });

  it('use every kind of power-up sooner or later, wherever they are in the race', () => {
    for (const kind of [
      'turbo',
      'oil',
      'bubble',
      'hook',
      'spring',
      'magnet',
      'boomerang',
      'ghost',
      'decoy',
      'swap',
      'ramp',
    ] as const) {
      const bot = new AiDriver(track, 'normal', 4);
      const k = kartAt(S0, 0, 15);
      let used = false;
      for (let i = 0; i < 30 / SIM_DT && !used; i++) {
        const input = bot.drive(k, SIM_DT, ctx(kind));
        used = input.item;
        stepKart(k, input, track, SIM_DT);
      }
      expect(used, kind).toBe(true);
    }
  });

  it('keep a bubble until something comes', () => {
    const wait = (threat: AiContext['threat']) => {
      const bot = new AiDriver(track, 'hard', 4);
      const k = kartAt(S0, 0, 15);
      let t = 0;
      while (t < 5 && !bot.drive(k, SIM_DT, ctx('bubble', { threat })).item) t += SIM_DT;
      return t;
    };
    expect(wait(null)).toBeGreaterThan(4);
    expect(wait({ kind: 'puck', near: 0.8, side: 0 })).toBeLessThan(1);
  });

  it('shake off a hook', () => {
    const bot = new AiDriver(track, 'normal', 4);
    const w = new Scene();
    w.add('me', S0);
    const b = w.add('bot', S0 + 35);
    w.give('me', 'hook');
    w.step('me');
    w.run(3.4, () => {
      const threat = w.sys.threat('bot', w.now);
      const input = bot.drive(b.kart, SIM_DT, { ...ctx('turbo'), item: null, threat });
      b.steer = input.steer;
      stepKart(b.kart, input, track, SIM_DT);
      w.racers[0].kart.s = track.wrapS(b.kart.s - 30);
    });
    expect(w.of('block')).toMatchObject([{ racer: 'bot', by: 'hook' }]);
  });
});
