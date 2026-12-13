import { ClockSync, INTERP_DELAY, SnapshotBuffer } from './interp';
import type { GameLink } from './link';
import type { GameEvent, NetKart } from './protocol';

/** Events the race reacts to (the rest belong to the lobby). */
export const RACE_EVENTS = [
  'progress',
  'finish',
  'item-pickup',
  'item-use',
  'item-hit',
  'results',
  'leave',
] as const;
export type RaceEvent = Extract<GameEvent, { t: (typeof RACE_EVENTS)[number] }>;

/** What a RaceSession needs from the network during an online race. */
export interface RaceNet {
  readonly role: 'host' | 'guest';
  /** Called once by the session: our race clock (seconds since the session started). */
  bind(clock: () => number): void;
  /** Smoothed state of a remote kart at our `clock` (null until something arrived). */
  sample(slot: number, clock: number): NetKart | null;
  /** Our karts' states (sent ~30 Hz). */
  sendState(clock: number, karts: NetKart[]): void;
  send(e: RaceEvent): void;
  /** Race events received since the last call, in order. */
  poll(): RaceEvent[];
  dispose(): void;
}

/** RaceNet over a GameLink (WebRTC DataChannels). */
export class LinkRaceNet implements RaceNet {
  private readonly sync = new ClockSync();
  private readonly buffers = new Map<number, SnapshotBuffer>();
  private queue: RaceEvent[] = [];
  private clock: (() => number) | null = null;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly link: GameLink,
    readonly role: 'host' | 'guest',
  ) {
    for (const t of RACE_EVENTS) {
      this.offs.push(link.on(t, (e) => this.queue.push(e as RaceEvent)));
    }
    link.onState((p) => {
      if (!this.clock) return;
      this.sync.observe(p.time, this.clock());
      for (const k of p.karts) {
        let b = this.buffers.get(k.slot);
        if (!b) this.buffers.set(k.slot, (b = new SnapshotBuffer()));
        b.push(p.time, k);
      }
    });
  }

  bind(clock: () => number): void {
    this.clock = clock;
  }

  sample(slot: number, clock: number): NetKart | null {
    return this.buffers.get(slot)?.sample(this.sync.toSender(clock) - INTERP_DELAY) ?? null;
  }

  sendState(clock: number, karts: NetKart[]): void {
    this.link.sendState({ time: clock, karts });
  }

  send(e: RaceEvent): void {
    this.link.send(e);
  }

  poll(): RaceEvent[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.clock = null;
  }
}
