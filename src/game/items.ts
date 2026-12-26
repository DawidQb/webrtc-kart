import type { Conditions, Projection, Track, World } from '../tracks/track';
import { forwardSpeed, sameLevel, type KartState } from './kart-physics';

export const ITEM_KINDS = [
  'turbo',
  'oil',
  'puck',
  'bubble',
  'hook',
  'spring',
  'magnet',
  'boomerang',
  'ghost',
  'decoy',
  'swap',
  'ramp',
] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** What can spin a kart out. */
export const HITTERS = ['oil', 'puck', 'boomerang', 'decoy'] as const;
export type HitBy = (typeof HITTERS)[number];
/** What a kart can fend off: a hit (with a bubble), a hook (by shaking it off too), a swap. */
export const STOPPABLE = [...HITTERS, 'hook', 'swap'] as const;
export type StopBy = (typeof STOPPABLE)[number];

/** These do something to the others: a ghost, whom nothing touches, can't use them. */
const AIMED: ReadonlySet<ItemKind> = new Set([
  'oil',
  'puck',
  'hook',
  'boomerang',
  'decoy',
  'swap',
] as const);

export const ITEMS = {
  boxRespawn: 3,
  pickupRadius: 2.2,
  /** Seconds the item roulette spins before the item can be used. */
  rollTime: 0.8,
  turboTime: 1.5,
  oilRadius: 1.6,
  oilSpin: 1.2,
  oilLifetime: 40,
  /** The dropper can't hit their own slick for this long (longer if it was thrown ahead). */
  oilGrace: 1,
  throwGrace: 4,
  /** Hold the button this long to throw oil ahead instead of dropping it. */
  throwHold: 0.25,
  throwFlight: 0.5,
  maxSlicks: 12,
  puckSpeed: 42,
  puckLifetime: 7,
  puckHitRadius: 1.8,
  puckSpin: 1.5,
  /** From this far away (m) its target is warned of a puck. */
  puckWarning: 120,
  /** After a spin-out nothing hits the kart for this long. */
  shieldTime: 2,
  bubbleTime: 6,
  /** A bursting bubble pushes karts within this distance away, this fast. */
  burstRadius: 6,
  burstPush: 5,
  hookReach: 60,
  hookTime: 3.5,
  hookPull: 9,
  hookDrag: 4,
  /** Steering hard from side to side this many times shakes a hook off. */
  hookFlips: 3,
  hookFlipTime: 0.8,
  /** With nobody in reach, a hook or a swap gives this much boost instead. */
  consolation: 0.7,
  springSpeed: 11,
  springTime: 0.95,
  springBoost: 0.7,
  magnetTime: 5,
  magnetRadius: 11,
  draftReach: 30,
  draftPull: 5,
  boomerangSpeed: 52,
  boomerangOut: 1.1,
  boomerangLifetime: 5,
  boomerangRadius: 1.9,
  boomerangSpin: 1.1,
  /** How many times it can be thrown again after a catch. */
  boomerangCatches: 2,
  ghostTime: 4,
  decoyRadius: 1.7,
  decoySpin: 1.2,
  swapReach: 120,
  swapDelay: 1,
  rampAhead: 15,
  rampLength: 5,
  rampHeight: 1.6,
  rampHalfWidth: 1.9,
  rampLifetime: 20,
} as const;

export interface ItemBox {
  x: number;
  y: number;
  z: number;
  /** Race time when the box comes back; active when <= now. */
  respawnAt: number;
}

/** An oil slick or a decoy box lying on the road. */
export interface OilSlick {
  id: number;
  x: number;
  y: number;
  z: number;
  owner: string;
  droppedAt: number;
  /** Thrown ahead from here; in the air until `droppedAt` + throwFlight. */
  from?: { x: number; y: number; z: number };
}

export interface Puck {
  id: number;
  owner: string;
  target: string | null;
  s: number;
  d: number;
  x: number;
  y: number;
  z: number;
  born: number;
}

export interface Boomerang {
  id: number;
  owner: string;
  s: number;
  d: number;
  x: number;
  y: number;
  z: number;
  born: number;
  /** On its way back to its owner. */
  back: boolean;
  /** Catches left after this throw. */
  left: number;
  /** Whom it has met already on this way (out or back). */
  met: Set<string>;
}

export interface Hook {
  id: number;
  owner: string;
  target: string;
  until: number;
  /** The target's device has seen whether a bubble stops it. */
  checked: boolean;
  sign: number;
  flips: number;
  flippedAt: number;
}

export interface Swap {
  id: number;
  owner: string;
  target: string;
  /** Race time when the two change places. */
  at: number;
}

export interface Ramp {
  id: number;
  owner: string;
  s: number;
  d: number;
  detour: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  placedAt: number;
}

export interface Holding {
  kind: ItemKind;
  /** Race time from which it can be used (after the roulette). */
  readyAt: number;
  /** Boomerang: how many catches are left. */
  left?: number;
}

/** What is going on with a kart: the race time until which each of these lasts. */
export interface Effects {
  bubble: number;
  ghost: number;
  magnet: number;
  /** Jumping on a spring. */
  aloft: number;
  /** Safe after a spin-out. */
  shield: number;
  /** Just changed places: the two may still overlap on one of the screens. */
  moved: number;
}
const NOTHING: Readonly<Effects> = {
  bubble: 0,
  ghost: 0,
  magnet: 0,
  aloft: 0,
  shield: 0,
  moved: 0,
};

/** Where a kart is and how it moves. */
export interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
}

/** Something aimed at a racer, for the warning on their screen. */
export interface Threat {
  kind: 'puck' | 'hook' | 'swap';
  /** 0 = far off, 1 = here. */
  near: number;
  /** A puck: how far to the left of the kart it comes (m). */
  side: number;
}

/** A racer as the item system sees it. */
export interface ItemRacer {
  id: string;
  kart: KartState;
  /** Race distance (for "who is ahead"). */
  distance: number;
  /** Item button pressed this step (edge). */
  use: boolean;
  /** Item button down now. Leave out if there is no telling a tap from a long press. */
  hold?: boolean;
  /** Steering, -1..1 (to shake off a hook). */
  steer?: number;
  /** Hit a wall or another kart this step. */
  bumped?: boolean;
  finished: boolean;
  /**
   * Simulated on this device (default). Online, a remote racer's pick-ups, item use and hits
   * are decided by its owner and arrive through `applyRemote`.
   */
  local?: boolean;
}

export type ItemEvent =
  | { type: 'pickup'; racer: string; kind: ItemKind; box: number }
  /** A box taken by a racer who already held an item. */
  | { type: 'box'; racer: string; box: number }
  | {
      type: 'use';
      racer: string;
      kind: ItemKind;
      /** Id of what it made, and where that was placed (online sync). */
      id?: number;
      x?: number;
      y?: number;
      z?: number;
      target?: string | null;
    }
  | { type: 'hit'; racer: string; by: HitBy; owner: string; id?: number }
  /** `racer` fended something off: their bubble burst, or they shook off a hook. */
  | { type: 'block'; racer: string; by: StopBy; owner: string; id: number }
  /** `racer` (who was at this spot) and `owner` have changed places. */
  | ({ type: 'swap'; racer: string; owner: string; id: number } & Spot)
  /** Caught their own boomerang and can throw it again. */
  | { type: 'catch'; racer: string; id: number; left: number }
  /** A clean landing after a spring (only told on the racer's own device). */
  | { type: 'bounce'; racer: string };

/** What another device reports about its racers (see ItemRacer.local). */
export type RemoteItemEvent =
  | { type: 'pickup'; racer: string; box: number; kind: ItemKind | null }
  | {
      type: 'use';
      racer: string;
      kind: ItemKind;
      id: number;
      x: number;
      y: number;
      z: number;
      target: string | null;
    }
  | { type: 'hit'; racer: string; by: HitBy; owner: string; id: number }
  | Extract<ItemEvent, { type: 'block' | 'swap' | 'catch' }>;

/** Item boxes, held items and everything they turn into, for one race. */
export class ItemSystem {
  readonly boxes: ItemBox[];
  slicks: OilSlick[] = [];
  decoys: OilSlick[] = [];
  pucks: Puck[] = [];
  boomerangs: Boomerang[] = [];
  hooks: Hook[] = [];
  swaps: Swap[] = [];
  ramps: Ramp[] = [];
  readonly held = new Map<string, Holding | null>();
  private readonly fx = new Map<string, Effects>();
  /** Oil: since when the button has been down. */
  private readonly pressed = new Map<string, number>();
  /** Jumping on a spring: whether nothing was bumped into so far. */
  private readonly springs = new Map<string, { since: number; clean: boolean }>();
  /** The racers of the last step. */
  private seen: readonly ItemRacer[] = [];
  private nextId: number;
  /** What the surroundings do to the road: pucks ride on a pontoon like everybody else. */
  world: Conditions | null = null;

  constructor(
    private readonly track: Track,
    readonly enabled: boolean,
    private readonly rnd: () => number = Math.random,
    /** First id (online, each device uses its own range). */
    idBase = 0,
  ) {
    this.nextId = idBase + 1;
    this.boxes = enabled
      ? track.itemBoxes().map((p) => ({ x: p.x, y: p.y, z: p.z, respawnAt: 0 }))
      : [];
  }

  holding(id: string): Holding | null {
    return this.held.get(id) ?? null;
  }

  effects(id: string): Readonly<Effects> {
    return this.fx.get(id) ?? NOTHING;
  }

  /** Equal-odds roll (no position weighting). */
  roll(): ItemKind {
    return ITEM_KINDS[Math.min(ITEM_KINDS.length - 1, Math.floor(this.rnd() * ITEM_KINDS.length))];
  }

  /** Do karts drive (or jump) through this one now? */
  untouchable(id: string, now: number): boolean {
    const e = this.effects(id);
    return e.ghost > now || e.aloft > now || e.moved > now;
  }

  /** How much the ramps people have put down raise the road here. */
  rampLift(p: Projection): number {
    let y = 0;
    for (const r of this.ramps) {
      if (this.track.onDetour(p.index) !== r.detour) continue;
      const into = this.track.deltaS(p.s, r.s);
      const aside = ITEMS.rampHalfWidth - Math.abs(p.d - r.d);
      if (into < 0 || into > ITEMS.rampLength || aside <= 0) continue;
      y = Math.max(y, (ITEMS.rampHeight * into) / ITEMS.rampLength) * Math.min(1, aside / 0.3);
    }
    return y;
  }

  /** The most pressing thing aimed at this racer. */
  threat(id: string, now: number): Threat | null {
    const me = this.seen.find((r) => r.id === id);
    if (!me) return null;
    let worst: Threat | null = null;
    const add = (kind: Threat['kind'], near: number, side = 0) => {
      if (!worst || near > worst.near) worst = { kind, near: Math.min(1, near), side };
    };
    for (const p of this.pucks) {
      if (p.target !== id) continue;
      const gap = this.track.deltaS(me.kart.s, p.s);
      if (gap > -5 && gap < ITEMS.puckWarning)
        add('puck', 1 - Math.max(0, gap) / ITEMS.puckWarning, p.d - me.kart.d);
    }
    for (const h of this.hooks) if (h.target === id) add('hook', 0.6);
    for (const w of this.swaps)
      if (w.target === id) add('swap', 1 - Math.max(0, w.at - now) / ITEMS.swapDelay / 2);
    return worst;
  }

  step(dt: number, now: number, racers: readonly ItemRacer[]): ItemEvent[] {
    if (!this.enabled) return [];
    this.seen = racers;
    const events: ItemEvent[] = [];
    const local = racers.filter((r) => r.local !== false);
    /** Extra speed (or drag) of the karts simulated here, by racer. */
    const tow = new Map<string, number>();

    this.takeBoxes(now, local, events);
    for (const r of local) this.button(r, now, racers, events);
    this.stepLying(now, local, events);
    this.stepPucks(dt, now, racers, events);
    this.stepBoomerangs(dt, now, racers, events);
    this.stepHooks(now, racers, tow, events);
    this.stepSwaps(now, racers, events);
    this.stepSprings(now, local, events);
    this.ramps = this.ramps.filter((r) => now - r.placedAt < ITEMS.rampLifetime);
    for (const r of local) {
      if (this.effects(r.id).magnet > now && this.drafting(r, racers))
        tow.set(r.id, Math.max(tow.get(r.id) ?? 0, ITEMS.draftPull));
      r.kart.tow = tow.get(r.id) ?? 0;
    }
    return events;
  }

  // ---------------------------------------------------------------- picking up and using

  private takeBoxes(now: number, local: readonly ItemRacer[], events: ItemEvent[]): void {
    this.boxes.forEach((box, bi) => {
      if (box.respawnAt > now) return;
      for (const r of local) {
        const k = r.kart;
        // A magnet takes a box from anywhere across the road, if there is a use for it.
        const pulls = this.effects(r.id).magnet > now && !this.holding(r.id) && !r.finished;
        const reach = pulls ? ITEMS.magnetRadius : ITEMS.pickupRadius;
        if (Math.hypot(k.x - box.x, k.z - box.z) > reach || Math.abs(k.y - box.y) > 3) continue;
        box.respawnAt = now + ITEMS.boxRespawn;
        if (!this.holding(r.id) && !r.finished) {
          const kind = this.roll();
          this.held.set(r.id, { kind, readyAt: now + ITEMS.rollTime });
          events.push({ type: 'pickup', racer: r.id, kind, box: bi });
        } else events.push({ type: 'box', racer: r.id, box: bi });
        break;
      }
    });
  }

  private button(
    r: ItemRacer,
    now: number,
    racers: readonly ItemRacer[],
    events: ItemEvent[],
  ): void {
    const h = this.holding(r.id);
    if (!h || now < h.readyAt || r.kart.spin > 0) {
      this.pressed.delete(r.id);
      return;
    }
    if (AIMED.has(h.kind) && this.effects(r.id).ghost > now) return;
    // Oil waits to see whether the button is only tapped (behind) or held (thrown ahead).
    if (h.kind === 'oil' && r.hold !== undefined) {
      if (r.use) this.pressed.set(r.id, now);
      const since = this.pressed.get(r.id);
      if (since === undefined) return;
      const ahead = now - since >= ITEMS.throwHold;
      if (r.hold && !ahead) return;
      this.pressed.delete(r.id);
      this.use(r, h, now, racers, events, ahead);
    } else if (r.use) this.use(r, h, now, racers, events, false);
  }

  private use(
    r: ItemRacer,
    h: Holding,
    now: number,
    racers: readonly ItemRacer[],
    events: ItemEvent[],
    ahead: boolean,
  ): void {
    this.held.set(r.id, null);
    const { kind } = h;
    const k = r.kart;
    if (kind === 'turbo') {
      k.boost = Math.max(k.boost, ITEMS.turboTime);
      events.push({ type: 'use', racer: r.id, kind });
      return;
    }
    const id = this.nextId++;
    let at: { x: number; y: number; z: number } = { x: k.x, y: k.y, z: k.z };
    let target: string | null = null;
    if (kind === 'oil' || kind === 'decoy') {
      const back = kind === 'oil' ? 2.6 : 3.2;
      at = ahead
        ? this.spotAhead(k, 14 + 0.6 * Math.max(0, forwardSpeed(k)))
        : { x: k.x - Math.sin(k.yaw) * back, y: k.y, z: k.z - Math.cos(k.yaw) * back };
    } else if (kind === 'ramp') {
      at = this.spotAhead(k, ITEMS.rampAhead, ITEMS.rampHalfWidth);
    } else if (kind === 'puck') target = racerAhead(r, racers)?.id ?? null;
    else if (kind === 'hook') target = this.inReach(r, racers, ITEMS.hookReach, now);
    else if (kind === 'swap') target = this.inReach(r, racers, ITEMS.swapReach, now);
    else if (kind === 'spring') {
      k.vy = Math.max(k.vy, 0) * 0.5 + ITEMS.springSpeed;
      k.onGround = false;
      k.drifting = false;
      k.driftCharge = 0;
      this.springs.set(r.id, { since: now, clean: true });
    }
    if ((kind === 'hook' || kind === 'swap') && !target)
      k.boost = Math.max(k.boost, ITEMS.consolation);
    this.make(kind, id, at, r.id, target, now, h.left);
    events.push({ type: 'use', racer: r.id, kind, id, ...at, target });
  }

  /** What using an item brings about, on whichever device it was used. */
  private make(
    kind: ItemKind,
    id: number,
    at: { x: number; y: number; z: number },
    owner: string,
    target: string | null,
    now: number,
    left: number = ITEMS.boomerangCatches,
  ): void {
    const { x, y, z } = at;
    const kart = this.seen.find((r) => r.id === owner)?.kart;
    switch (kind) {
      case 'oil':
      case 'decoy': {
        const o: OilSlick = { id, x, y, z, owner, droppedAt: now };
        if (kart && Math.hypot(kart.x - x, kart.z - z) > 8)
          o.from = { x: kart.x, y: kart.y + 0.8, z: kart.z };
        const list = kind === 'oil' ? this.slicks : this.decoys;
        list.push(o);
        if (list.length > ITEMS.maxSlicks) list.shift();
        break;
      }
      case 'puck': {
        const pr = this.track.project(x, y, z);
        this.pucks.push({ id, owner, target, s: pr.s + 2, d: pr.d, x, y: y + 0.5, z, born: now });
        break;
      }
      case 'boomerang': {
        const pr = this.track.project(x, y, z, kart?.hint);
        const met = new Set<string>();
        const p = { id, owner, s: pr.s + 1.5, d: pr.d, x, y: y + 0.7, z };
        this.boomerangs.push({ ...p, born: now, back: false, left, met });
        break;
      }
      case 'hook':
        if (target)
          this.hooks.push({
            id,
            owner,
            target,
            until: now + ITEMS.hookTime,
            checked: false,
            sign: 0,
            flips: 0,
            flippedAt: -9,
          });
        break;
      case 'swap':
        if (target) this.swaps.push({ id, owner, target, at: now + ITEMS.swapDelay });
        break;
      case 'ramp': {
        const pr = this.track.project(x, y, z);
        const ramp = { id, owner, s: pr.s, d: pr.d, detour: this.track.onDetour(pr.index) };
        this.ramps.push({ ...ramp, x, y, z, yaw: Math.atan2(pr.tx, pr.tz), placedAt: now });
        break;
      }
      case 'bubble':
        this.set(owner, 'bubble', now + ITEMS.bubbleTime);
        break;
      case 'ghost':
        this.set(owner, 'ghost', now + ITEMS.ghostTime);
        break;
      case 'magnet':
        this.set(owner, 'magnet', now + ITEMS.magnetTime);
        break;
      case 'spring':
        this.set(owner, 'aloft', now + ITEMS.springTime);
        break;
    }
  }

  private set(id: string, what: keyof Effects, until: number): void {
    this.fx.set(id, { ...this.effects(id), [what]: until });
  }

  /** A place on the road ahead of a kart, `room` metres from its edges. */
  private spotAhead(k: KartState, far: number, room = 1): { x: number; y: number; z: number } {
    const t = this.track;
    const lim = t.halfWidth - room;
    const d = Math.max(-lim, Math.min(lim, k.d));
    // (Past the end of a detour, the lap itself.)
    const way = t.detour;
    const detour = !!way && t.onDetour(k.hint) && k.s + far < way.to;
    const p = t.pointAt(k.s + far, d, detour);
    const pr = t.project(p.x, p.y, p.z);
    return { x: p.x, y: t.groundHeight(pr) + (this.world?.lift(pr) ?? 0), z: p.z };
  }

  private inReach(
    me: ItemRacer,
    racers: readonly ItemRacer[],
    reach: number,
    now: number,
  ): string | null {
    const o = racerAhead(me, racers);
    if (!o || o.distance - me.distance > reach || this.effects(o.id).ghost > now) return null;
    return o.id;
  }

  // ---------------------------------------------------------------- hitting and fending off

  /** Something reaches a kart simulated here. Is it spent now? */
  private strike(
    r: ItemRacer,
    by: HitBy,
    spin: number,
    owner: string,
    id: number,
    now: number,
    events: ItemEvent[],
  ): boolean {
    const e = this.effects(r.id);
    if (e.bubble > now) {
      events.push({ type: 'block', racer: r.id, by, owner, id });
      this.burst(r.id, now);
      return true;
    }
    if (e.shield > now) return false;
    spinOut(r.kart, spin);
    this.set(r.id, 'shield', now + spin + ITEMS.shieldTime);
    events.push({ type: 'hit', racer: r.id, by, owner, id });
    return true;
  }

  /** A bubble bursts and pushes the karts round it away. Each device pushes its own. */
  private burst(id: string, now: number): void {
    if (this.effects(id).bubble <= now) return;
    this.set(id, 'bubble', 0);
    const me = this.seen.find((r) => r.id === id)?.kart;
    if (!me) return;
    for (const r of this.seen) {
      if (r.id === id || r.local === false || this.untouchable(r.id, now)) continue;
      const k = r.kart;
      const [dx, dz] = [k.x - me.x, k.z - me.z];
      const dist = Math.hypot(dx, dz);
      if (dist > ITEMS.burstRadius || dist < 1e-6 || !sameLevel(k.y, me.y)) continue;
      k.vx += (dx / dist) * ITEMS.burstPush;
      k.vz += (dz / dist) * ITEMS.burstPush;
    }
  }

  /** Oil slicks and decoys (only racers simulated here can hit them; others report their hits). */
  private stepLying(now: number, local: readonly ItemRacer[], events: ItemEvent[]): void {
    const lie = (list: OilSlick[], by: 'oil' | 'decoy', radius: number, spin: number) =>
      list.filter((o) => {
        const age = now - o.droppedAt;
        if (age >= ITEMS.oilLifetime) return false;
        if (o.from && age < ITEMS.throwFlight) return true;
        for (const r of local) {
          if (r.id === o.owner && age < (o.from ? ITEMS.throwGrace : ITEMS.oilGrace)) continue;
          const k = r.kart;
          if (!k.onGround || this.untouchable(r.id, now)) continue;
          if (Math.hypot(k.x - o.x, k.z - o.z) > radius || Math.abs(k.y - o.y) > 2) continue;
          if (this.strike(r, by, spin, o.owner, o.id, now, events)) return false;
        }
        return true;
      });
    this.slicks = lie(this.slicks, 'oil', ITEMS.oilRadius, ITEMS.oilSpin);
    this.decoys = lie(this.decoys, 'decoy', ITEMS.decoyRadius, ITEMS.decoySpin);
  }

  /** Homing pucks: follow the track, then home in on the target when close. */
  private stepPucks(
    dt: number,
    now: number,
    racers: readonly ItemRacer[],
    events: ItemEvent[],
  ): void {
    this.pucks = this.pucks.filter((p) => {
      if (now - p.born > ITEMS.puckLifetime) return false;
      const target = racers.find((r) => r.id === p.target);
      const step = ITEMS.puckSpeed * dt;
      if (
        target &&
        !this.untouchable(target.id, now) &&
        Math.hypot(target.kart.x - p.x, target.kart.z - p.z) < 14 &&
        Math.abs(target.kart.y + 0.5 - p.y) < 2.5
      ) {
        const tk = target.kart;
        const dx = tk.x - p.x;
        const dz = tk.z - p.z;
        const dist = Math.hypot(dx, dz) || 1;
        const mv = Math.min(step, dist);
        p.x += (dx / dist) * mv;
        p.z += (dz / dist) * mv;
        p.y = tk.y + 0.5;
        const pr = this.track.project(p.x, p.y - 0.5, p.z, this.track.index(p.s));
        p.s = pr.s;
        p.d = pr.d;
      } else {
        p.s += step;
        const wantD = target ? target.kart.d : p.d;
        p.d += Math.max(-step * 0.5, Math.min(step * 0.5, wantD - p.d));
        const lim = this.track.halfWidth;
        p.d = Math.max(-lim, Math.min(lim, p.d));
        this.along(p, !!target && this.track.onDetour(target.kart.hint), 0.5);
      }
      // Anyone in its way gets hit (not the thrower).
      for (const r of racers) {
        if (r.id === p.owner) continue;
        const near = Math.hypot(r.kart.x - p.x, r.kart.z - p.z) < ITEMS.puckHitRadius;
        if (!near) continue;
        if (this.untouchable(r.id, now)) {
          // Under a jumping kart or through a ghost: it has lost its target for good.
          if (r.id === p.target) p.target = null;
          continue;
        }
        if (Math.abs(r.kart.y + 0.5 - p.y) >= 2.5) continue;
        // A remote racer's owner decides whether the puck really hit (their `hit` arrives
        // soon); here it just disappears instead of circling the kart.
        if (r.local !== false) this.strike(r, 'puck', ITEMS.puckSpin, p.owner, p.id, now, events);
        return false;
      }
      return true;
    });
  }

  /** Boomerangs: out along the road, then straight back to whoever threw them. */
  private stepBoomerangs(
    dt: number,
    now: number,
    racers: readonly ItemRacer[],
    events: ItemEvent[],
  ): void {
    this.boomerangs = this.boomerangs.filter((b) => {
      const owner = racers.find((r) => r.id === b.owner);
      if (!owner || now - b.born > ITEMS.boomerangLifetime) return false;
      if (!b.back && now - b.born > ITEMS.boomerangOut) {
        b.back = true;
        b.met.clear();
      }
      const step = ITEMS.boomerangSpeed * dt;
      if (!b.back) {
        b.s += step;
        // It leans a little towards the next kart.
        let next: ItemRacer | null = null;
        let gap = 40;
        for (const r of racers) {
          const far = this.track.deltaS(r.kart.s, b.s);
          if (r !== owner && far > 0 && far < gap) [next, gap] = [r, far];
        }
        if (next) b.d += Math.max(-9 * dt, Math.min(9 * dt, next.kart.d - b.d));
        this.along(b, this.track.onDetour(owner.kart.hint), 0.7);
      } else {
        const k = owner.kart;
        const [dx, dy, dz] = [k.x - b.x, k.y + 0.7 - b.y, k.z - b.z];
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 2.2 + step) {
          if (owner.local !== false && b.left > 0 && !this.holding(b.owner) && k.spin <= 0) {
            this.held.set(b.owner, { kind: 'boomerang', readyAt: now, left: b.left - 1 });
            events.push({ type: 'catch', racer: b.owner, id: b.id, left: b.left - 1 });
          }
          return false;
        }
        b.x += (dx / dist) * step;
        b.y += (dy / dist) * step;
        b.z += (dz / dist) * step;
      }
      for (const r of racers) {
        if (r === owner || r.local === false || b.met.has(r.id)) continue;
        if (this.untouchable(r.id, now)) continue;
        const k = r.kart;
        if (Math.hypot(k.x - b.x, k.z - b.z) > ITEMS.boomerangRadius) continue;
        if (Math.abs(k.y + 0.7 - b.y) > 2) continue;
        b.met.add(r.id);
        this.strike(r, 'boomerang', ITEMS.boomerangSpin, b.owner, b.id, now, events);
      }
      return true;
    });
  }

  /** Put something that flies along the road at its place on it. */
  private along(
    o: { s: number; d: number; x: number; y: number; z: number },
    detour: boolean,
    h: number,
  ) {
    const pt = this.track.pointAt(o.s, o.d, detour);
    o.x = pt.x;
    o.z = pt.z;
    o.y = pt.y + (this.world?.lift(this.track.projectionAt(o.s)) ?? 0) + h;
  }

  private stepHooks(
    now: number,
    racers: readonly ItemRacer[],
    tow: Map<string, number>,
    events: ItemEvent[],
  ): void {
    this.hooks = this.hooks.filter((h) => {
      const o = racers.find((r) => r.id === h.owner);
      const t = racers.find((r) => r.id === h.target);
      if (!o || !t || o.finished || t.finished || now > h.until || o.kart.spin > 0) return false;
      if (this.effects(t.id).ghost > now) return false;
      if (t.local !== false) {
        const torn = this.shaken(h, t.steer ?? 0, now);
        if (torn || (!h.checked && this.effects(t.id).bubble > now)) {
          events.push({ type: 'block', racer: t.id, by: 'hook', owner: o.id, id: h.id });
          if (!torn) this.burst(t.id, now);
          return false;
        }
        h.checked = true;
      }
      const gap = t.distance - o.distance;
      if (gap < 6 || gap > ITEMS.hookReach + 30) {
        // Swung past: a last tug.
        if (gap < 6 && o.local !== false) o.kart.boost = Math.max(o.kart.boost, 0.4);
        return false;
      }
      if (o.local !== false) tow.set(o.id, ITEMS.hookPull);
      if (t.local !== false) tow.set(t.id, -ITEMS.hookDrag);
      return true;
    });
  }

  /** Has the hooked driver thrown the wheel from side to side often enough? */
  private shaken(h: Hook, steer: number, now: number): boolean {
    const sign = Math.abs(steer) > 0.5 ? Math.sign(steer) : 0;
    if (!sign || sign === h.sign) return false;
    if (h.sign) h.flips = now - h.flippedAt < ITEMS.hookFlipTime ? h.flips + 1 : 1;
    h.sign = sign;
    h.flippedAt = now;
    return h.flips >= ITEMS.hookFlips;
  }

  /** Swaps: the device of the one in front decides, and tells the other where to go. */
  private stepSwaps(now: number, racers: readonly ItemRacer[], events: ItemEvent[]): void {
    this.swaps = this.swaps.filter((w) => {
      const o = racers.find((r) => r.id === w.owner);
      const t = racers.find((r) => r.id === w.target);
      if (!o || !t) return false;
      if (now < w.at) return true;
      // Their word on it is still on its way.
      if (t.local === false) return now < w.at + 2.5;
      const e = this.effects(t.id);
      const gap = t.distance - o.distance;
      if (e.bubble > now || e.ghost > now || o.finished || t.finished || gap <= 0 || gap > 200) {
        events.push({ type: 'block', racer: t.id, by: 'swap', owner: o.id, id: w.id });
        this.burst(t.id, now);
        return false;
      }
      const [front, rear] = [snapshot(t.kart), snapshot(o.kart)];
      this.place(t.kart, rear);
      if (o.local !== false) this.place(o.kart, front);
      for (const r of [o, t]) this.set(r.id, 'moved', now + 0.7);
      const { x, y, z, yaw, vx, vz } = front;
      const spot = { x, y, z, yaw, vx, vz };
      events.push({ type: 'swap', racer: t.id, owner: o.id, id: w.id, ...spot });
      return false;
    });
  }

  private place(k: KartState, at: Spot & { hint: number; onGround: boolean }): void {
    Object.assign(k, at, { vy: 0, drifting: false, driftCharge: 0 });
    const p = this.track.project(k.x, k.y, k.z, at.hint);
    k.hint = p.index;
    k.s = p.s;
    k.d = p.d;
  }

  private stepSprings(now: number, local: readonly ItemRacer[], events: ItemEvent[]): void {
    for (const r of local) {
      const j = this.springs.get(r.id);
      if (!j) continue;
      if (r.bumped || r.kart.spin > 0) j.clean = false;
      if (!r.kart.onGround || now - j.since < 0.1) continue;
      this.springs.delete(r.id);
      this.set(r.id, 'aloft', 0);
      if (!j.clean) continue;
      r.kart.boost = Math.max(r.kart.boost, ITEMS.springBoost);
      events.push({ type: 'bounce', racer: r.id });
    }
  }

  /** Close enough behind somebody to be drawn along (with a magnet)? */
  private drafting(me: ItemRacer, racers: readonly ItemRacer[]): boolean {
    const k = me.kart;
    const [fx, fz] = [Math.sin(k.yaw), Math.cos(k.yaw)];
    return racers.some((r) => {
      if (r.id === me.id || !sameLevel(r.kart.y, k.y)) return false;
      const [dx, dz] = [r.kart.x - k.x, r.kart.z - k.z];
      const ahead = dx * fx + dz * fz;
      return ahead > 0 && ahead < ITEMS.draftReach && Math.abs(dx * fz - dz * fx) < 4;
    });
  }

  // ---------------------------------------------------------------- the other device

  /**
   * Apply what another device decided for its racers. Returns the matching local events
   * (sounds, HUD); unknown ids are ignored (already gone here).
   */
  applyRemote(e: RemoteItemEvent, now: number): ItemEvent[] {
    if (!this.enabled) return [];
    if (e.type === 'pickup') {
      const box = this.boxes[e.box];
      if (box) box.respawnAt = now + ITEMS.boxRespawn;
      if (!e.kind) return [{ type: 'box', racer: e.racer, box: e.box }];
      this.held.set(e.racer, { kind: e.kind, readyAt: now + ITEMS.rollTime });
      return [{ type: 'pickup', racer: e.racer, kind: e.kind, box: e.box }];
    }
    if (e.type === 'use') {
      this.held.set(e.racer, null);
      this.make(e.kind, e.id, e, e.racer, e.target, now);
      return [{ type: 'use', racer: e.racer, kind: e.kind }];
    }
    if (e.type === 'catch') {
      this.boomerangs = this.boomerangs.filter((b) => b.id !== e.id);
      this.held.set(e.racer, { kind: 'boomerang', readyAt: now, left: e.left });
      return [e];
    }
    if (e.type === 'swap') {
      this.swaps = this.swaps.filter((w) => w.id !== e.id);
      const owner = this.seen.find((r) => r.id === e.owner);
      const other = this.seen.find((r) => r.id === e.racer);
      for (const id of [e.owner, e.racer]) this.set(id, 'moved', now + 0.7);
      if (!owner || !other || owner.local === false) return [e];
      const { x, y, z, yaw, vx, vz } = e;
      const { hint, onGround } = other.kart;
      this.place(owner.kart, { x, y, z, yaw, vx, vz, hint, onGround });
      return [e];
    }
    this.drop(e.by, e.id);
    if (e.type === 'block') {
      this.burst(e.racer, now);
      return [e];
    }
    const spin = e.by === 'puck' ? ITEMS.puckSpin : ITEMS.oilSpin;
    this.set(e.racer, 'shield', now + spin + ITEMS.shieldTime);
    return [{ type: 'hit', racer: e.racer, by: e.by, owner: e.owner }];
  }

  /** Something met its kart on the other device. (A boomerang flies on.) */
  private drop(by: StopBy, id: number): void {
    const others = (o: { id: number }) => o.id !== id;
    if (by === 'oil') this.slicks = this.slicks.filter(others);
    else if (by === 'decoy') this.decoys = this.decoys.filter(others);
    else if (by === 'puck') this.pucks = this.pucks.filter(others);
    else if (by === 'hook') this.hooks = this.hooks.filter(others);
    else if (by === 'swap') this.swaps = this.swaps.filter(others);
  }
}

/** The road with the ramps people have put on it, for the karts to drive on. */
export class ItemRoad implements Conditions {
  constructor(
    private readonly items: () => ItemSystem,
    private readonly world: World | null,
  ) {}
  lift(p: Projection): number {
    return (this.world?.lift(p) ?? 0) + this.items().rampLift(p);
  }
  depth(p: Projection): number {
    return this.world?.depth(p) ?? 0;
  }
  push(p: Projection): { x: number; z: number } | null {
    return this.world?.push(p) ?? null;
  }
  boosts(p: Projection): boolean {
    return this.world?.boosts?.(p) ?? false;
  }
  rocks() {
    return this.world?.rocks?.() ?? [];
  }
}

function snapshot(k: KartState): Spot & { hint: number; onGround: boolean } {
  const { x, y, z, yaw, vx, vz, hint, onGround } = k;
  return { x, y, z, yaw, vx, vz, hint, onGround };
}

/** The racer directly ahead in the race (smallest positive distance gap), if any. */
export function racerAhead(me: ItemRacer, racers: readonly ItemRacer[]): ItemRacer | null {
  let best: ItemRacer | null = null;
  for (const r of racers) {
    if (r === me || r.finished) continue;
    const gap = r.distance - me.distance;
    if (gap > 0 && (!best || gap < best.distance - me.distance)) best = r;
  }
  return best;
}

export function spinOut(k: KartState, seconds: number): void {
  k.spin = Math.max(k.spin, seconds);
  k.drifting = false;
  k.driftCharge = 0;
  k.boost = 0;
}
