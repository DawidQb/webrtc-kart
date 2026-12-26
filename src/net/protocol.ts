/**
 * Game traffic over the two DataChannels (see PRD §15.2).
 *  - `state` channel: compact binary kart states, sent ~20–30 Hz, unordered and unreliable.
 *  - `events` channel: JSON events, reliable and ordered.
 * Both carry PROTOCOL_VERSION; peers on different versions refuse to play together.
 */
import { DRIVER_IDS, type DriverId } from '../game/drivers';
import { HITTERS, ITEM_KINDS, STOPPABLE } from '../game/items';
import type { HitBy, ItemKind, StopBy } from '../game/items';
import type { Difficulty } from '../settings';
import { TRACK_IDS, type TrackId } from '../tracks/types';

export const PROTOCOL_VERSION = 3;

// ---------------------------------------------------------------- state (binary)

export interface NetKart {
  /** Racer slot in the race (0..3). */
  slot: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vy: number;
  vz: number;
  drifting: boolean;
  driftDir: -1 | 0 | 1;
  onGround: boolean;
  /** Seconds of boost / spin-out left, drift charge (s). */
  boost: number;
  spin: number;
  driftCharge: number;
  /** Visual steering, -1..1. */
  steer: number;
}

export interface StatePacket {
  /** Sequence number (wraps at 65536): drop packets older than the newest. */
  seq: number;
  /** Sender's race clock (s). */
  time: number;
  karts: NetKart[];
}

const STATE_TYPE = 1;
const HEADER = 1 + 1 + 2 + 4 + 1; // version, type, seq, time, count
const KART_BYTES = 26;
const MAX_KARTS = 4;
const clampInt = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));
/** Seconds (0..5.1) to a byte. */
const secByte = (s: number) => clampInt(s * 50, 0, 255);

export function encodeState(p: StatePacket): ArrayBuffer {
  const karts = p.karts.slice(0, MAX_KARTS);
  const buf = new ArrayBuffer(HEADER + karts.length * KART_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, PROTOCOL_VERSION);
  v.setUint8(1, STATE_TYPE);
  v.setUint16(2, p.seq & 0xffff);
  v.setFloat32(4, p.time);
  v.setUint8(8, karts.length);
  karts.forEach((k, i) => {
    const o = HEADER + i * KART_BYTES;
    v.setUint8(o, k.slot);
    v.setFloat32(o + 1, k.x);
    v.setFloat32(o + 5, k.y);
    v.setFloat32(o + 9, k.z);
    const yaw = Math.atan2(Math.sin(k.yaw), Math.cos(k.yaw)); // wrap to [-π, π]
    v.setInt16(o + 13, clampInt((yaw / Math.PI) * 32767, -32767, 32767));
    v.setInt16(o + 15, clampInt(k.vx * 100, -32767, 32767));
    v.setInt16(o + 17, clampInt(k.vy * 100, -32767, 32767));
    v.setInt16(o + 19, clampInt(k.vz * 100, -32767, 32767));
    const flags = (k.drifting ? 1 : 0) | (k.onGround ? 2 : 0) | ((k.driftDir + 1) << 2); // bits 2–3
    v.setUint8(o + 21, flags);
    v.setUint8(o + 22, secByte(k.boost));
    v.setUint8(o + 23, secByte(k.spin));
    v.setUint8(o + 24, secByte(k.driftCharge));
    v.setInt8(o + 25, clampInt(k.steer * 127, -127, 127));
  });
  return buf;
}

export type Decoded<T> = { ok: true; msg: T } | { ok: false; reason: 'version' | 'invalid' };

export function decodeState(data: ArrayBuffer): Decoded<StatePacket> {
  if (!(data instanceof ArrayBuffer) || data.byteLength < HEADER)
    return { ok: false, reason: 'invalid' };
  const v = new DataView(data);
  if (v.getUint8(0) !== PROTOCOL_VERSION) return { ok: false, reason: 'version' };
  if (v.getUint8(1) !== STATE_TYPE) return { ok: false, reason: 'invalid' };
  const count = v.getUint8(8);
  if (count > MAX_KARTS || data.byteLength !== HEADER + count * KART_BYTES)
    return { ok: false, reason: 'invalid' };
  const karts: NetKart[] = [];
  for (let i = 0; i < count; i++) {
    const o = HEADER + i * KART_BYTES;
    const flags = v.getUint8(o + 21);
    const dir = ((flags >> 2) & 3) - 1;
    const k: NetKart = {
      slot: v.getUint8(o),
      x: v.getFloat32(o + 1),
      y: v.getFloat32(o + 5),
      z: v.getFloat32(o + 9),
      yaw: (v.getInt16(o + 13) / 32767) * Math.PI,
      vx: v.getInt16(o + 15) / 100,
      vy: v.getInt16(o + 17) / 100,
      vz: v.getInt16(o + 19) / 100,
      drifting: (flags & 1) !== 0,
      onGround: (flags & 2) !== 0,
      driftDir: (dir < -1 || dir > 1 ? 0 : dir) as -1 | 0 | 1,
      boost: v.getUint8(o + 22) / 50,
      spin: v.getUint8(o + 23) / 50,
      driftCharge: v.getUint8(o + 24) / 50,
      steer: v.getInt8(o + 25) / 127,
    };
    if (k.slot >= MAX_KARTS || ![k.x, k.y, k.z].every(Number.isFinite)) {
      return { ok: false, reason: 'invalid' };
    }
    karts.push(k);
  }
  return { ok: true, msg: { seq: v.getUint16(2), time: v.getFloat32(4), karts } };
}

/** Is sequence number `a` newer than `b` (with 16-bit wrap-around)? */
export function seqNewer(a: number, b: number): boolean {
  const d = (a - b) & 0xffff;
  return d !== 0 && d < 0x8000;
}

// ---------------------------------------------------------------- events (JSON)

export interface RaceSettings {
  track: TrackId;
  powerUps: boolean;
  difficulty: Difficulty;
  laps: number;
}

export interface ResultEntry {
  slot: number;
  /** Finish time (s), or null = DNF. */
  time: number | null;
  bestLap: number | null;
}

/** Every event, keyed by `t`. `v` is added on the wire. */
export type GameEvent =
  /** First message after connecting: protocol check + player info. */
  | { t: 'hello'; protocol: number; name: string; driver: DriverId; color: number }
  | { t: 'player'; name: string; driver: DriverId; color: number }
  | { t: 'settings'; settings: RaceSettings }
  | { t: 'ready'; ready: boolean }
  | { t: 'rematch' }
  /** Host: the race starts `delay` ms after this message is received; `seed` drives the grid and items. */
  | { t: 'start'; delay: number; seed: number; slots: { host: number; guest: number } }
  | { t: 'progress'; slot: number; lap: number; cp: number }
  | { t: 'finish'; slot: number; time: number; bestLap: number | null }
  /** A box taken by `slot`; `kind` is null if they already held an item. */
  | { t: 'item-pickup'; slot: number; box: number; kind: ItemKind | null }
  | {
      t: 'item-use';
      slot: number;
      kind: ItemKind;
      id: number;
      x: number;
      y: number;
      z: number;
      target: number | null;
    }
  | { t: 'item-hit'; slot: number; by: HitBy; owner: number; id: number }
  /** `slot` fended it off: a bubble burst, or a hook was shaken off. */
  | { t: 'item-block'; slot: number; by: StopBy; owner: number; id: number }
  /** `slot`, who was here, has changed places with `owner`. */
  | {
      t: 'item-swap';
      slot: number;
      owner: number;
      id: number;
      x: number;
      y: number;
      z: number;
      yaw: number;
      vx: number;
      vz: number;
    }
  /** `slot` caught their boomerang and can throw it `left` more times after the next one. */
  | { t: 'item-catch'; slot: number; id: number; left: number }
  /** Host: item box respawn times (race clock, s), by box index. */
  | { t: 'boxes'; respawnAt: number[] }
  | { t: 'results'; rows: ResultEntry[] }
  | { t: 'leave' }
  | { t: 'ping'; at: number }
  | { t: 'pong'; at: number };

export type EventType = GameEvent['t'];

type Check = (v: unknown) => boolean;
const isNum: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt =
  (lo: number, hi: number): Check =>
  (v) =>
    Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const isBool: Check = (v) => typeof v === 'boolean';
const isStr =
  (max: number): Check =>
  (v) =>
    typeof v === 'string' && v.length <= max;
const oneOf =
  (...xs: unknown[]): Check =>
  (v) =>
    xs.includes(v);
const nullable =
  (c: Check): Check =>
  (v) =>
    v === null || c(v);
const slot = isInt(0, 3);
const kind = oneOf(...ITEM_KINDS);
const id = isInt(0, 2 ** 31);
const color = isInt(0, 7);
const driver = oneOf(...DRIVER_IDS);
const time = (v: unknown) => isNum(v) && (v as number) >= 0 && (v as number) < 3600;
const obj =
  (shape: Record<string, Check>): Check =>
  (v) =>
    !!v && typeof v === 'object' && Object.entries(shape).every(([k, c]) => c((v as never)[k]));

const SCHEMA: Record<EventType, Record<string, Check>> = {
  hello: { protocol: isInt(0, 1e6), name: isStr(24), driver, color },
  player: { name: isStr(24), driver, color },
  settings: {
    settings: obj({
      track: oneOf(...TRACK_IDS),
      powerUps: isBool,
      difficulty: oneOf('easy', 'normal', 'hard'),
      laps: isInt(1, 9),
    }),
  },
  ready: { ready: isBool },
  rematch: {},
  start: {
    delay: isInt(0, 10_000),
    seed: isInt(0, 2 ** 32 - 1),
    slots: obj({ host: slot, guest: slot }),
  },
  progress: { slot, lap: isInt(0, 10), cp: isInt(0, 63) },
  finish: { slot, time, bestLap: nullable(time) },
  'item-pickup': { slot, box: isInt(0, 255), kind: nullable(kind) },
  'item-use': {
    slot,
    kind,
    id,
    x: isNum,
    y: isNum,
    z: isNum,
    target: nullable(slot),
  },
  'item-hit': { slot, by: oneOf(...HITTERS), owner: slot, id },
  'item-block': { slot, by: oneOf(...STOPPABLE), owner: slot, id },
  'item-swap': {
    slot,
    owner: slot,
    id,
    x: isNum,
    y: isNum,
    z: isNum,
    yaw: isNum,
    vx: isNum,
    vz: isNum,
  },
  'item-catch': { slot, id, left: isInt(0, 9) },
  boxes: { respawnAt: (v) => Array.isArray(v) && v.length <= 256 && v.every(isNum) },
  results: {
    rows: (v) =>
      Array.isArray(v) &&
      v.length <= 4 &&
      v.every(obj({ slot, time: nullable(time), bestLap: nullable(time) })),
  },
  leave: {},
  ping: { at: isNum },
  pong: { at: isNum },
};

export function encodeEvent(e: GameEvent): string {
  return JSON.stringify({ v: PROTOCOL_VERSION, ...e });
}

/** Parse and validate an event from the peer (untrusted input). */
export function decodeEvent(raw: unknown): Decoded<GameEvent> {
  let m: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.length > 64_000) return { ok: false, reason: 'invalid' };
    try {
      m = JSON.parse(raw);
    } catch {
      return { ok: false, reason: 'invalid' };
    }
  }
  if (!m || typeof m !== 'object') return { ok: false, reason: 'invalid' };
  const rec = m as Record<string, unknown>;
  if (rec.v !== PROTOCOL_VERSION) return { ok: false, reason: 'version' };
  const schema = SCHEMA[rec.t as EventType];
  if (!schema || !Object.hasOwn(SCHEMA, rec.t as string)) return { ok: false, reason: 'invalid' };
  for (const [k, check] of Object.entries(schema))
    if (!check(rec[k])) return { ok: false, reason: 'invalid' };
  // Keep only known fields.
  const out: Record<string, unknown> = { t: rec.t };
  for (const k of Object.keys(schema)) out[k] = rec[k];
  return { ok: true, msg: out as GameEvent };
}
