import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connection, type ConnectionOptions } from '../src/net/connection';
import {
  CODE_LENGTH,
  makeRoomCode,
  parseRoomCode,
  parseSignal,
  pickTransport,
  roomFromHash,
  roomLink,
} from '../src/net/signaling';
import { readConfig } from '../src/config';
import { mulberry32 } from '../src/util/rng';
import { createFakePeer, FakePeer, memoryBus } from './helpers/fake-net';

describe('signaling messages', () => {
  it('accepts well-formed messages of this version', () => {
    expect(parseSignal({ v: 1, type: 'join', from: 'g1' })).toBeTruthy();
    expect(parseSignal({ v: 1, type: 'offer', from: 'h', to: 'g', sdp: 'v=0' })).toBeTruthy();
    expect(
      parseSignal({ v: 1, type: 'ice', from: 'h', to: 'g', candidate: { candidate: 'c' } }),
    ).toBeTruthy();
  });

  it('rejects anything else (other versions, missing fields, junk)', () => {
    for (const bad of [
      null,
      'join',
      { v: 2, type: 'join', from: 'g' },
      { v: 1, type: 'hack', from: 'g' },
      { v: 1, type: 'join' },
      { v: 1, type: 'offer', from: 'h', sdp: 'x' }, // no `to`
      { v: 1, type: 'answer', from: 'h', to: 'g' }, // no sdp
      { v: 1, type: 'ice', from: 'h', to: 'g', candidate: null },
      { v: 1, type: 'join', from: 'x'.repeat(200) },
    ]) {
      expect(parseSignal(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('room codes and links', () => {
  it('makes 4-character codes without look-alike characters', () => {
    const rnd = mulberry32(1);
    for (let i = 0; i < 500; i++) {
      const c = makeRoomCode(rnd);
      expect(c).toMatch(new RegExp(`^[A-HJKMNP-Z2-9]{${CODE_LENGTH}}$`));
    }
  });

  it('normalises typed codes', () => {
    expect(parseRoomCode('kx7p')).toBe('KX7P');
    expect(parseRoomCode(' KX-7P ')).toBe('KX7P');
    expect(parseRoomCode('KX7')).toBeNull();
    expect(parseRoomCode('KX7PQ')).toBeNull();
    expect(parseRoomCode('KO1P')).toBeNull(); // O and 1 are never used
  });

  it('reads and builds #room links', () => {
    expect(roomFromHash('#room=kx7p')).toBe('KX7P');
    expect(roomFromHash('#foo=1&room=AB2C')).toBe('AB2C');
    expect(roomFromHash('#room=nope!')).toBeNull();
    expect(roomFromHash('')).toBeNull();
    expect(roomLink('AB2C', { origin: 'https://x.io', pathname: '/webrtc-kart/' })).toBe(
      'https://x.io/webrtc-kart/#room=AB2C',
    );
  });

  it('uses Supabase only when configured and not forced local', () => {
    const conf = readConfig({
      VITE_SUPABASE_URL: 'https://a.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'k',
    });
    expect(pickTransport(conf, false).local).toBe(false);
    expect(pickTransport(conf, true).local).toBe(true);
    expect(pickTransport(readConfig({}), false).local).toBe(true);
  });
});

describe('Connection', () => {
  let bus: ReturnType<typeof memoryBus>;
  let opts: ConnectionOptions;

  beforeEach(() => {
    vi.useFakeTimers();
    bus = memoryBus();
    FakePeer.all = [];
    FakePeer.openDelay = 50;
    opts = {
      transport: bus.factory,
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      createPeer: createFakePeer,
      random: mulberry32(9),
    };
  });
  afterEach(() => vi.useRealTimers());

  async function hostWaiting() {
    const host = Connection.host(opts);
    await vi.advanceTimersByTimeAsync(700); // probe wait
    expect(host.status).toBe('waiting');
    expect(host.code).toHaveLength(4);
    return host;
  }

  it('host and guest connect, then signaling is shut down', async () => {
    const host = await hostWaiting();
    const guest = Connection.join(host.code, { ...opts, random: mulberry32(10) });
    await vi.advanceTimersByTimeAsync(200);
    expect(host.status).toBe('connected');
    expect(guest.status).toBe('connected');
    expect(host.signaling).toBe(false);
    expect(guest.signaling).toBe(false);
    expect(bus.openCount()).toBe(0); // no more signaling traffic possible
    // Both DataChannels exist with the right reliability settings.
    const [pc] = FakePeer.all;
    expect(pc.config.iceServers![0].urls).toContain('stun:');
    const state = pc.channels.find((c) => c.label === 'state')!;
    const events = pc.channels.find((c) => c.label === 'events')!;
    expect(state.init).toEqual({ ordered: false, maxRetransmits: 0 });
    expect(events.init).toEqual({ ordered: true });
    // ICE candidates were exchanged both ways (the host's overtakes its offer: it must be kept).
    expect(FakePeer.all.every((p) => p.ice.length > 0)).toBe(true);
  });

  it('exchanges events (JSON) and state messages both ways', async () => {
    const host = await hostWaiting();
    const guest = Connection.join(host.code, opts);
    await vi.advanceTimersByTimeAsync(200);
    const got: unknown[] = [];
    const gotState: unknown[] = [];
    guest.onEvent((m) => got.push(m));
    host.onEvent((m) => got.push(m));
    guest.onState((d) => gotState.push(d));
    expect(host.sendEvent({ t: 'hello', n: 1 })).toBe(true);
    expect(guest.sendEvent({ t: 'hi' })).toBe(true);
    expect(host.sendState('kart:1')).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(got).toEqual([{ t: 'hello', n: 1 }, { t: 'hi' }]);
    expect(gotState).toEqual(['kart:1']);
  });

  it('nothing is sent before the channels are open', async () => {
    const host = await hostWaiting();
    expect(host.sendEvent({ t: 'x' })).toBe(false);
    expect(host.sendState('x')).toBe(false);
  });

  it('a guest with a wrong code gets "not found" after the join timeout', async () => {
    const guest = Connection.join('ZZZZ', { ...opts, joinTimeout: 3000 });
    await vi.advanceTimersByTimeAsync(2900);
    expect(guest.status).toBe('waiting');
    const joins = bus.sent.filter((s) => s.msg.type === 'join');
    expect(joins.length).toBeGreaterThanOrEqual(2); // retries
    await vi.advanceTimersByTimeAsync(200);
    expect(guest.status).toBe('closed');
    expect(guest.error).toBe('not-found');
    expect(bus.openCount()).toBe(0);
  });

  it('a second guest joining mid-handshake is told the room is full', async () => {
    FakePeer.openDelay = 2000;
    const host = await hostWaiting();
    const g1 = Connection.join(host.code, { ...opts, random: mulberry32(1) });
    await vi.advanceTimersByTimeAsync(50);
    const g2 = Connection.join(host.code, { ...opts, random: mulberry32(2) });
    await vi.advanceTimersByTimeAsync(100);
    expect(g2.error).toBe('full');
    await vi.advanceTimersByTimeAsync(2000);
    expect(g1.status).toBe('connected');
    expect(host.status).toBe('connected');
  });

  it('a host avoids a code someone else is already hosting', async () => {
    const h1 = Connection.host({ ...opts, random: mulberry32(5) });
    await vi.advanceTimersByTimeAsync(700);
    // Same seed: the first code collides, so the second host must pick another one.
    const h2 = Connection.host({ ...opts, random: mulberry32(5) });
    await vi.advanceTimersByTimeAsync(2000);
    expect(h2.status).toBe('waiting');
    expect(h2.code).not.toBe(h1.code);
  });

  it('ignores signals addressed to someone else and junk injected into the room', async () => {
    const host = await hostWaiting();
    bus.inject(host.code, { v: 1, type: 'answer', from: 'evil', to: host.id, sdp: 'answer:p999' });
    bus.inject(host.code, { v: 1, type: 'offer', from: 'evil', to: 'someone', sdp: 'x' });
    bus.inject(host.code, { v: 9, type: 'join', from: 'evil' });
    bus.inject(host.code, { nonsense: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(host.status).toBe('waiting');
    expect(FakePeer.all).toHaveLength(0);
  });

  it('reports "failed" if WebRTC cannot connect', async () => {
    FakePeer.openDelay = 60_000;
    const host = await hostWaiting();
    const guest = Connection.join(host.code, opts);
    await vi.advanceTimersByTimeAsync(100);
    FakePeer.all[0].fail();
    expect(host.error).toBe('failed');
    await vi.advanceTimersByTimeAsync(21_000); // connect timeout
    expect(guest.error).toBe('failed');
  });

  it('when one side leaves, the other sees the connection close (no error)', async () => {
    const host = await hostWaiting();
    const guest = Connection.join(host.code, opts);
    await vi.advanceTimersByTimeAsync(200);
    const seen: string[] = [];
    guest.onStatus((c) => seen.push(c.status));
    host.close();
    expect(guest.status).toBe('closed');
    expect(guest.error).toBeNull();
    expect(seen).toEqual(['closed']);
  });
});
