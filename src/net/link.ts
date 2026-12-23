import type { DriverId } from '../game/drivers';
import type { Connection } from './connection';
import {
  decodeEvent,
  decodeState,
  encodeEvent,
  encodeState,
  PROTOCOL_VERSION,
  seqNewer,
  type EventType,
  type GameEvent,
  type StatePacket,
} from './protocol';

export interface PlayerInfo {
  name: string;
  driver: DriverId;
  color: number;
}

type Handler<T extends EventType> = (e: Extract<GameEvent, { t: T }>) => void;

/**
 * The game's view of a connection: typed, validated events and kart states. On connect both
 * sides say `hello`; a peer on another protocol version is refused (`versionMismatch`).
 */
export class GameLink {
  remote: PlayerInfo | null = null;
  versionMismatch = false;
  /** Messages dropped as invalid (bad or hostile peer). */
  invalid = 0;
  /** Wall time (ms, Date.now) of the last valid message from the peer. */
  lastHeard = Date.now();
  /** The peer said it is leaving. */
  peerLeft = false;
  private lastSeq: number | null = null;
  private seq = 0;
  private readonly handlers = new Map<EventType, ((e: GameEvent) => void)[]>();
  private readonly stateHandlers: ((p: StatePacket) => void)[] = [];
  private readonly changeHandlers: (() => void)[] = [];

  constructor(
    readonly conn: Connection,
    private readonly me: () => PlayerInfo,
  ) {
    conn.onEvent((raw) => this.handleEvent(raw));
    conn.onState((raw) => this.handleState(raw));
    const greet = () => {
      if (conn.status === 'connected') {
        this.send({ t: 'hello', protocol: PROTOCOL_VERSION, ...this.me() });
      }
    };
    conn.onStatus(() => {
      greet();
      this.changed();
    });
    greet();
    // Closing the tab (or leaving the page): say goodbye and close the connection ourselves, so
    // the friend knows at once. Left to the browser, the friend's side may only find out once
    // the connection times out, many seconds later.
    const bye = () => {
      if (conn.status === 'connected') this.send({ t: 'leave' });
      conn.close();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', bye);
      conn.onStatus(() => {
        if (conn.status === 'closed') window.removeEventListener('pagehide', bye);
      });
    }
  }

  /** Connected, and the peer said hello on our protocol version. */
  get ready(): boolean {
    return this.conn.status === 'connected' && !!this.remote && !this.versionMismatch;
  }

  send(e: GameEvent): boolean {
    return this.conn.sendEvent(JSON.parse(encodeEvent(e)));
  }

  sendState(p: Omit<StatePacket, 'seq'>): boolean {
    this.seq = (this.seq + 1) & 0xffff;
    return this.conn.sendState(encodeState({ ...p, seq: this.seq }));
  }

  on<T extends EventType>(t: T, cb: Handler<T>): () => void {
    const list = this.handlers.get(t) ?? [];
    list.push(cb as (e: GameEvent) => void);
    this.handlers.set(t, list);
    return () => list.splice(list.indexOf(cb as (e: GameEvent) => void), 1);
  }

  onState(cb: (p: StatePacket) => void): () => void {
    this.stateHandlers.push(cb);
    return () => this.stateHandlers.splice(this.stateHandlers.indexOf(cb), 1);
  }

  /** Any change worth re-rendering for (status, hello, version). */
  onChange(cb: () => void): () => void {
    this.changeHandlers.push(cb);
    return () => this.changeHandlers.splice(this.changeHandlers.indexOf(cb), 1);
  }

  private changed(): void {
    for (const cb of [...this.changeHandlers]) cb();
  }

  private refuse(): void {
    if (this.versionMismatch) return;
    this.versionMismatch = true;
    this.changed();
    this.conn.close();
  }

  private handleEvent(raw: unknown): void {
    if (this.versionMismatch) return;
    const d = decodeEvent(raw);
    if (!d.ok) {
      if (d.reason === 'version') this.refuse();
      else this.invalid++;
      return;
    }
    const e = d.msg;
    this.lastHeard = Date.now();
    if (e.t === 'leave') this.peerLeft = true;
    if (e.t === 'hello') {
      if (e.protocol !== PROTOCOL_VERSION) return this.refuse();
      this.remote = { name: e.name, driver: e.driver, color: e.color };
      this.changed();
    } else if (e.t === 'player') {
      this.remote = { name: e.name, driver: e.driver, color: e.color };
      this.changed();
    }
    for (const cb of this.handlers.get(e.t) ?? []) cb(e);
  }

  private handleState(raw: unknown): void {
    if (this.versionMismatch || !(raw instanceof ArrayBuffer)) return;
    const d = decodeState(raw);
    if (!d.ok) {
      if (d.reason === 'version') this.refuse();
      else this.invalid++;
      return;
    }
    this.lastHeard = Date.now();
    // Unordered channel: ignore packets older than the newest one seen.
    if (this.lastSeq !== null && !seqNewer(d.msg.seq, this.lastSeq)) return;
    this.lastSeq = d.msg.seq;
    for (const cb of this.stateHandlers) cb(d.msg);
  }
}
