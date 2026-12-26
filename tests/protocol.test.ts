import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connection } from '../src/net/connection';
import { GameLink } from '../src/net/link';
import {
  decodeEvent,
  decodeState,
  encodeEvent,
  encodeState,
  PROTOCOL_VERSION,
  seqNewer,
  type EventType,
  type GameEvent,
  type NetKart,
  type StatePacket,
} from '../src/net/protocol';
import { createFakePeer, FakePeer, memoryBus } from './helpers/fake-net';

/** One example of every event type (the test fails if a new type has no example). */
const EXAMPLES: { [T in EventType]: Extract<GameEvent, { t: T }> } = {
  hello: { t: 'hello', protocol: PROTOCOL_VERSION, name: 'Zosia', driver: 'mermaid', color: 3 },
  player: { t: 'player', name: 'Grażyna ✨', driver: 'neptune', color: 7 },
  settings: {
    t: 'settings',
    settings: { track: 'neon', powerUps: false, difficulty: 'hard', laps: 3 },
  },
  ready: { t: 'ready', ready: true },
  rematch: { t: 'rematch' },
  start: { t: 'start', delay: 3000, seed: 4_000_000_000, slots: { host: 0, guest: 1 } },
  progress: { t: 'progress', slot: 1, lap: 2, cp: 15 },
  finish: { t: 'finish', slot: 0, time: 125.25, bestLap: 40.5 },
  'item-pickup': { t: 'item-pickup', slot: 2, box: 7, kind: 'puck' },
  'item-use': { t: 'item-use', slot: 0, kind: 'oil', id: 42, x: 1.5, y: 7, z: -3.25, target: null },
  'item-hit': { t: 'item-hit', slot: 3, by: 'puck', owner: 0, id: 43 },
  'item-block': { t: 'item-block', slot: 1, by: 'hook', owner: 0, id: 44 },
  'item-swap': {
    t: 'item-swap',
    slot: 1,
    owner: 2,
    id: 45,
    x: 1,
    y: 2.5,
    z: -3,
    yaw: 0.5,
    vx: 20,
    vz: -4,
  },
  'item-catch': { t: 'item-catch', slot: 1, id: 46, left: 1 },
  boxes: { t: 'boxes', respawnAt: [0, 12.5, 0, 3] },
  results: {
    t: 'results',
    rows: [
      { slot: 1, time: 120.5, bestLap: 39.75 },
      { slot: 0, time: null, bestLap: null },
    ],
  },
  leave: { t: 'leave' },
  ping: { t: 'ping', at: 1234.5 },
  pong: { t: 'pong', at: 1234.5 },
};

describe('events', () => {
  for (const [type, e] of Object.entries(EXAMPLES)) {
    it(`round-trips "${type}"`, () => {
      const wire = encodeEvent(e);
      expect(JSON.parse(wire).v).toBe(PROTOCOL_VERSION);
      expect(decodeEvent(wire)).toEqual({ ok: true, msg: e });
      expect(decodeEvent(JSON.parse(wire))).toEqual({ ok: true, msg: e }); // already parsed
    });
  }

  it('reports a version mismatch', () => {
    const wire = JSON.parse(encodeEvent(EXAMPLES.ready));
    expect(decodeEvent({ ...wire, v: PROTOCOL_VERSION + 1 })).toEqual({
      ok: false,
      reason: 'version',
    });
    expect(decodeEvent({ t: 'ready', ready: true })).toEqual({ ok: false, reason: 'version' });
  });

  it('rejects malformed or hostile events', () => {
    const v = PROTOCOL_VERSION;
    for (const bad of [
      'not json',
      '[]',
      { v, t: 'nope' },
      { v, t: 'toString' },
      { v, t: '__proto__' },
      { v, t: 'ready', ready: 'yes' },
      { v, t: 'progress', slot: 9, lap: 1, cp: 0 },
      { v, t: 'finish', slot: 0, time: -1, bestLap: null },
      { v, t: 'finish', slot: 0, time: NaN, bestLap: null },
      { v, t: 'player', name: 'x'.repeat(100), driver: 'goat', color: 1 },
      { v, t: 'player', name: 'x', driver: 'goat', color: 99 },
      { v, t: 'player', name: 'x', driver: 'mario', color: 1 },
      { v, t: 'player', name: 'x', color: 1 },
      {
        v,
        t: 'settings',
        settings: { track: 'moon', powerUps: true, difficulty: 'easy', laps: 3 },
      },
      { v, t: 'item-use', slot: 0, kind: 'banana', id: 1, x: 0, y: 0, z: 0, target: null },
      { v, t: 'item-pickup', slot: 0, box: 1, kind: 'banana' },
      { v, t: 'item-hit', slot: 0, by: 'swap', owner: 1, id: 1 },
      { v, t: 'item-block', slot: 0, by: 'turbo', owner: 1, id: 1 },
      { v, t: 'item-catch', slot: 0, id: 1, left: 1000 },
      { v, t: 'boxes', respawnAt: new Array(1000).fill(0) },
      { v, t: 'results', rows: [{ slot: 0, time: 'fast', bestLap: null }] },
      'x'.repeat(70_000),
    ]) {
      expect(decodeEvent(bad).ok, JSON.stringify(bad).slice(0, 80)).toBe(false);
    }
  });

  it('drops unknown extra fields', () => {
    const d = decodeEvent({ v: PROTOCOL_VERSION, t: 'ready', ready: false, evil: 'x' });
    expect(d).toEqual({ ok: true, msg: { t: 'ready', ready: false } });
  });
});

describe('kart state', () => {
  const kart = (slot: number): NetKart => ({
    slot,
    x: 123.456,
    y: 7.25,
    z: -88.125,
    yaw: 2.5,
    vx: 21.37,
    vy: -3.5,
    vz: -12.01,
    drifting: true,
    driftDir: -1,
    onGround: false,
    boost: 1.24,
    spin: 0,
    driftCharge: 2.1,
    steer: -0.5,
  });

  it('round-trips compactly with small quantization error', () => {
    const p: StatePacket = { seq: 65535, time: 61.25, karts: [kart(0), kart(3)] };
    const buf = encodeState(p);
    expect(buf.byteLength).toBe(9 + 2 * 26); // tiny: ~60 bytes for two karts
    const d = decodeState(buf);
    expect(d.ok).toBe(true);
    if (!d.ok) return;
    expect(d.msg.seq).toBe(65535);
    expect(d.msg.time).toBeCloseTo(61.25);
    expect(d.msg.karts.map((k) => k.slot)).toEqual([0, 3]);
    const k = d.msg.karts[0];
    const src = kart(0);
    expect(k.x).toBeCloseTo(src.x, 3);
    expect(k.y).toBeCloseTo(src.y, 3);
    expect(k.z).toBeCloseTo(src.z, 3);
    expect(k.yaw).toBeCloseTo(src.yaw, 3);
    for (const f of ['vx', 'vy', 'vz'] as const)
      expect(Math.abs(k[f] - src[f])).toBeLessThan(0.006);
    expect(k).toMatchObject({ drifting: true, driftDir: -1, onGround: false, spin: 0 });
    expect(k.boost).toBeCloseTo(1.24, 1);
    expect(k.driftCharge).toBeCloseTo(2.1, 1);
    expect(k.steer).toBeCloseTo(-0.5, 2);
  });

  it('wraps yaw and clamps out-of-range values instead of corrupting them', () => {
    const d = decodeState(
      encodeState({
        seq: 1,
        time: 0,
        karts: [{ ...kart(1), yaw: 2.5 + 4 * Math.PI, vx: 9999, boost: 99, driftDir: 1 }],
      }),
    );
    if (!d.ok) throw new Error('decode failed');
    const k = d.msg.karts[0];
    expect(k.yaw).toBeCloseTo(2.5, 3);
    expect(k.vx).toBeCloseTo(327.67);
    expect(k.boost).toBeCloseTo(5.1);
    expect(k.driftDir).toBe(1);
  });

  it('detects a version mismatch and rejects corrupt packets', () => {
    const buf = encodeState({ seq: 1, time: 0, karts: [kart(0)] });
    const other = buf.slice(0);
    new DataView(other).setUint8(0, PROTOCOL_VERSION + 1);
    expect(decodeState(other)).toEqual({ ok: false, reason: 'version' });
    expect(decodeState(buf.slice(0, buf.byteLength - 1))).toEqual({ ok: false, reason: 'invalid' });
    expect(decodeState(new ArrayBuffer(3))).toEqual({ ok: false, reason: 'invalid' });
    const badSlot = buf.slice(0);
    new DataView(badSlot).setUint8(9, 200);
    expect(decodeState(badSlot).ok).toBe(false);
    const nan = buf.slice(0);
    new DataView(nan).setFloat32(10, NaN);
    expect(decodeState(nan).ok).toBe(false);
  });

  it('orders sequence numbers across the 16-bit wrap', () => {
    expect(seqNewer(2, 1)).toBe(true);
    expect(seqNewer(1, 2)).toBe(false);
    expect(seqNewer(0, 65535)).toBe(true);
    expect(seqNewer(65535, 0)).toBe(false);
    expect(seqNewer(5, 5)).toBe(false);
  });
});

describe('GameLink', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakePeer.all = [];
  });
  afterEach(() => vi.useRealTimers());

  async function pair() {
    const bus = memoryBus();
    const opts = { transport: bus.factory, iceServers: [], createPeer: createFakePeer };
    const hc = Connection.host(opts);
    const host = new GameLink(hc, () => ({ name: 'Host', driver: 'chopin' as const, color: 1 }));
    await vi.advanceTimersByTimeAsync(700);
    const gc = Connection.join(hc.code, opts);
    const guest = new GameLink(gc, () => ({
      name: 'Guest',
      driver: 'archduke' as const,
      color: 5,
    }));
    await vi.advanceTimersByTimeAsync(200);
    return { host, guest };
  }

  it('both sides say hello and learn each other’s name and colour', async () => {
    const { host, guest } = await pair();
    expect(host.ready && guest.ready).toBe(true);
    expect(host.remote).toEqual({ name: 'Guest', driver: 'archduke' as const, color: 5 });
    expect(guest.remote).toEqual({ name: 'Host', driver: 'chopin' as const, color: 1 });
  });

  it('delivers typed events and fresh states; drops stale and invalid ones', async () => {
    const { host, guest } = await pair();
    const got: GameEvent[] = [];
    guest.on('settings', (e) => got.push(e));
    guest.on('start', (e) => got.push(e));
    host.send(EXAMPLES.settings);
    host.send(EXAMPLES.start);
    host.conn.sendEvent({ v: PROTOCOL_VERSION, t: 'settings', settings: { track: 'moon' } });
    const states: number[] = [];
    guest.onState((p) => states.push(p.seq));
    host.sendState({ time: 1, karts: [] });
    host.sendState({ time: 2, karts: [] });
    await vi.advanceTimersByTimeAsync(1);
    expect(got).toEqual([EXAMPLES.settings, EXAMPLES.start]);
    expect(guest.invalid).toBe(1);
    expect(states).toEqual([1, 2]);
    // A late (reordered) packet is ignored.
    (guest as unknown as { handleState(b: ArrayBuffer): void }).handleState(
      encodeState({ seq: 1, time: 0.5, karts: [] }),
    );
    expect(states).toEqual([1, 2]);
  });

  it('refuses a peer on another protocol version, on either channel', async () => {
    const { host, guest } = await pair();
    host.conn.sendEvent({
      v: PROTOCOL_VERSION + 1,
      t: 'hello',
      protocol: 2,
      name: 'X',
      driver: 'goat',
      color: 0,
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(guest.versionMismatch).toBe(true);
    expect(guest.ready).toBe(false);
    expect(guest.conn.status).toBe('closed');

    const p2 = await pair();
    const buf = encodeState({ seq: 1, time: 0, karts: [] });
    new DataView(buf).setUint8(0, 99);
    p2.host.conn.sendState(buf);
    await vi.advanceTimersByTimeAsync(1);
    expect(p2.guest.versionMismatch).toBe(true);
  });
});
