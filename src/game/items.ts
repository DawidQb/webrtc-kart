import type { Conditions, Track } from '../tracks/track';
import type { KartState } from './kart-physics';

export type ItemKind = 'turbo' | 'oil' | 'puck';
export const ITEM_KINDS: readonly ItemKind[] = ['turbo', 'oil', 'puck'];

export const ITEMS = {
  boxRespawn: 3,
  pickupRadius: 2.2,
  /** Seconds the item roulette spins before the item can be used. */
  rollTime: 0.8,
  turboTime: 1.5,
  oilRadius: 1.6,
  oilSpin: 1.2,
  oilLifetime: 40,
  /** The dropper can't hit their own slick for this long. */
  oilGrace: 1,
  maxSlicks: 12,
  puckSpeed: 42,
  puckLifetime: 7,
  puckHitRadius: 1.8,
  puckSpin: 1.5,
} as const;

export interface ItemBox {
  x: number;
  y: number;
  z: number;
  /** Race time when the box comes back; active when <= now. */
  respawnAt: number;
}

export interface OilSlick {
  id: number;
  x: number;
  y: number;
  z: number;
  owner: string;
  droppedAt: number;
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

export interface Holding {
  kind: ItemKind;
  /** Race time from which it can be used (after the roulette). */
  readyAt: number;
}

/** A racer as the item system sees it. */
export interface ItemRacer {
  id: string;
  kart: KartState;
  /** Race distance (for "who is ahead"). */
  distance: number;
  /** Item button pressed this step (edge). */
  use: boolean;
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
      /** Oil slick / puck id, and where it was placed (online sync). */
      id?: number;
      x?: number;
      y?: number;
      z?: number;
      target?: string | null;
    }
  | { type: 'hit'; racer: string; by: 'oil' | 'puck'; owner: string; id?: number };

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
  | { type: 'hit'; racer: string; by: 'oil' | 'puck'; owner: string; id: number };

/** Item boxes, held items, oil slicks and homing pucks for one race. */
export class ItemSystem {
  readonly boxes: ItemBox[];
  slicks: OilSlick[] = [];
  pucks: Puck[] = [];
  readonly held = new Map<string, Holding | null>();
  private nextId: number;
  /** What the surroundings do to the road: pucks ride on a pontoon like everybody else. */
  world: Conditions | null = null;

  constructor(
    private readonly track: Track,
    readonly enabled: boolean,
    private readonly rnd: () => number = Math.random,
    /** First slick/puck id (online, each device uses its own range). */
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

  /** Equal-odds roll (no position weighting). */
  roll(): ItemKind {
    return ITEM_KINDS[Math.min(ITEM_KINDS.length - 1, Math.floor(this.rnd() * ITEM_KINDS.length))];
  }

  step(dt: number, now: number, racers: readonly ItemRacer[]): ItemEvent[] {
    if (!this.enabled) return [];
    const events: ItemEvent[] = [];

    const local = racers.filter((r) => r.local !== false);

    // Pick-ups.
    this.boxes.forEach((box, bi) => {
      if (box.respawnAt > now) return;
      for (const r of local) {
        const k = r.kart;
        if (Math.hypot(k.x - box.x, k.z - box.z) > ITEMS.pickupRadius || Math.abs(k.y - box.y) > 3)
          continue;
        box.respawnAt = now + ITEMS.boxRespawn;
        if (!this.holding(r.id) && !r.finished) {
          const kind = this.roll();
          this.held.set(r.id, { kind, readyAt: now + ITEMS.rollTime });
          events.push({ type: 'pickup', racer: r.id, kind, box: bi });
        } else events.push({ type: 'box', racer: r.id, box: bi });
        break;
      }
    });

    // Using items.
    for (const r of local) {
      const h = this.holding(r.id);
      if (!r.use || !h || now < h.readyAt || r.kart.spin > 0) continue;
      this.held.set(r.id, null);
      const k = r.kart;
      if (h.kind === 'turbo') {
        k.boost = Math.max(k.boost, ITEMS.turboTime);
        events.push({ type: 'use', racer: r.id, kind: h.kind });
      } else if (h.kind === 'oil') {
        const back = 2.6;
        const o = this.addSlick(
          this.nextId++,
          k.x - Math.sin(k.yaw) * back,
          k.y,
          k.z - Math.cos(k.yaw) * back,
          r.id,
          now,
        );
        events.push({ type: 'use', racer: r.id, kind: h.kind, id: o.id, x: o.x, y: o.y, z: o.z });
      } else {
        const target = racerAhead(r, racers);
        const p = this.addPuck(this.nextId++, k.x, k.y, k.z, r.id, target?.id ?? null, now);
        events.push({
          type: 'use',
          racer: r.id,
          kind: h.kind,
          id: p.id,
          x: k.x,
          y: k.y,
          z: k.z,
          target: p.target,
        });
      }
    }

    // Oil slicks (only racers simulated here can hit them; others report their hits).
    this.slicks = this.slicks.filter((o) => now - o.droppedAt < ITEMS.oilLifetime);
    for (const o of [...this.slicks]) {
      for (const r of local) {
        if (r.id === o.owner && now - o.droppedAt < ITEMS.oilGrace) continue;
        const k = r.kart;
        if (!k.onGround || Math.hypot(k.x - o.x, k.z - o.z) > ITEMS.oilRadius) continue;
        if (Math.abs(k.y - o.y) > 2) continue;
        spinOut(k, ITEMS.oilSpin);
        this.slicks = this.slicks.filter((x) => x !== o);
        events.push({ type: 'hit', racer: r.id, by: 'oil', owner: o.owner, id: o.id });
        break;
      }
    }

    // Homing pucks: follow the track, then home in on the target when close.
    const alive: Puck[] = [];
    for (const p of this.pucks) {
      if (now - p.born > ITEMS.puckLifetime) continue;
      const target = racers.find((r) => r.id === p.target);
      const step = ITEMS.puckSpeed * dt;
      let hit: ItemRacer | null = null;
      if (
        target &&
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
        const pt = this.track.pointAt(p.s, p.d, !!target && this.track.onDetour(target.kart.hint));
        p.x = pt.x;
        p.z = pt.z;
        const lift = this.world?.lift(this.track.projectionAt(p.s)) ?? 0;
        p.y = pt.y + lift + 0.5;
      }
      // Anyone in its way gets hit (not the thrower).
      for (const r of racers) {
        if (r.id === p.owner) continue;
        if (
          Math.hypot(r.kart.x - p.x, r.kart.z - p.z) < ITEMS.puckHitRadius &&
          Math.abs(r.kart.y + 0.5 - p.y) < 2.5
        ) {
          hit = r;
          break;
        }
      }
      if (hit && hit.local !== false) {
        spinOut(hit.kart, ITEMS.puckSpin);
        events.push({ type: 'hit', racer: hit.id, by: 'puck', owner: p.owner, id: p.id });
      } else if (!hit) alive.push(p);
      // A remote racer's owner decides whether the puck really hit (their `hit` arrives soon);
      // here it just disappears instead of circling the kart.
    }
    this.pucks = alive;
    return events;
  }

  /**
   * Apply what another device decided for its racers. Returns the matching local events
   * (sounds, HUD); unknown slick/puck ids are ignored (already gone here).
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
      if (e.kind === 'oil') this.addSlick(e.id, e.x, e.y, e.z, e.racer, now);
      else if (e.kind === 'puck') this.addPuck(e.id, e.x, e.y, e.z, e.racer, e.target, now);
      return [{ type: 'use', racer: e.racer, kind: e.kind }];
    }
    this.slicks = this.slicks.filter((o) => o.id !== e.id);
    this.pucks = this.pucks.filter((p) => p.id !== e.id);
    return [{ type: 'hit', racer: e.racer, by: e.by, owner: e.owner }];
  }

  private addSlick(id: number, x: number, y: number, z: number, owner: string, now: number) {
    const o: OilSlick = { id, x, y, z, owner, droppedAt: now };
    this.slicks.push(o);
    if (this.slicks.length > ITEMS.maxSlicks) this.slicks.shift();
    return o;
  }

  private addPuck(
    id: number,
    x: number,
    y: number,
    z: number,
    owner: string,
    target: string | null,
    now: number,
  ) {
    const pr = this.track.project(x, y, z);
    const p: Puck = { id, owner, target, s: pr.s + 2, d: pr.d, x, y: y + 0.5, z, born: now };
    this.pucks.push(p);
    return p;
  }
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
