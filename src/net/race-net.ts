import { COUNTDOWN } from '../game/race';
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
  'item-block',
  'item-swap',
  'item-catch',
  'results',
  'leave',
] as const;
export type RaceEvent = Extract<GameEvent, { t: (typeof RACE_EVENTS)[number] }>;

/** No message at all for this long (ms) = the friend is gone. */
export const SILENCE_TIMEOUT = 5000;
/**
 * A gap this long (ms) between our own checks means *we* were frozen (busy main thread, hidden
 * tab): the friend's messages may still be waiting in our queue, so the silence restarts.
 */
const SELF_STALL = 1000;
/**
 * Until the friend's race has got past the countdown, they may still be building the race or
 * drawing its first frames (a slow device can freeze for seconds there, compiling shaders and
 * uploading textures, even after sending its first kart state): wait this long (ms) instead,
 * as long as their browser still answers. A page closed while it was that busy can't say goodbye.
 */
export const STARTUP_GRACE = 20000;

/** What a RaceSession needs from the network during an online race. */
export interface RaceNet {
  readonly role: 'host' | 'guest';
  /**
   * The friend is gone: the connection closed, they left, or nothing arrived for
   * SILENCE_TIMEOUT (STARTUP_GRACE while their race may still be loading). Sticky; there is no reconnect.
   */
  readonly lost: boolean;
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
  private gone = false;
  /** Silence is measured from the later of this and the last message. */
  private quietSince = Date.now();
  private lastCheck = 0;
  /** A kart state arrived since bind(): the friend's race is running. */
  private racing = false;

  constructor(
    private readonly link: GameLink,
    readonly role: 'host' | 'guest',
  ) {
    for (const t of RACE_EVENTS) {
      this.offs.push(link.on(t, (e) => this.queue.push(e as RaceEvent)));
    }
    const offState = link.onState((p) => {
      if (!this.clock) return;
      // The friend's race clock has passed the countdown: their race is up and running.
      if (p.time >= COUNTDOWN) this.racing = true;
      this.sync.observe(p.time, this.clock());
      for (const k of p.karts) {
        let b = this.buffers.get(k.slot);
        if (!b) this.buffers.set(k.slot, (b = new SnapshotBuffer()));
        b.push(p.time, k);
      }
    });
    this.offs.push(offState);
  }

  get lost(): boolean {
    if (this.gone) return true;
    const l = this.link;
    const now = Date.now();
    if (this.lastCheck && now - this.lastCheck > SELF_STALL) {
      console.warn(`net: this page stalled for ${now - this.lastCheck} ms`);
      this.quietSince = now;
    }
    this.lastCheck = now;
    // If their browser no longer answers, neither a page still loading nor our own freeze is the
    // reason for the silence.
    const silent = l.conn.unreachable
      ? now - l.lastHeard > SILENCE_TIMEOUT
      : this.racing
        ? now - Math.max(l.lastHeard, this.quietSince) > SILENCE_TIMEOUT
        : now - this.quietSince > STARTUP_GRACE;
    if (l.conn.status === 'closed' || l.peerLeft || silent) {
      // Why the friend is considered gone, for anyone debugging a dropped race.
      console.warn(
        `net: friend lost (connection ${l.conn.status}${l.conn.unreachable ? ' (unreachable)' : ''}, left ${l.peerLeft}, silent ${silent}, ` +
          `racing ${this.racing}, last heard ${now - l.lastHeard} ms ago, ` +
          `quiet window ${now - this.quietSince} ms)`,
      );
      this.gone = true;
      // Close our side too, so a silent peer that comes back sees the end as well.
      l.conn.close();
    }
    return this.gone;
  }

  bind(clock: () => number): void {
    this.clock = clock;
    this.quietSince = Date.now();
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
