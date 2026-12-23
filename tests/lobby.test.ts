import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connection } from '../src/net/connection';
import { GameLink } from '../src/net/link';
import { Lobby, otherColor } from '../src/net/lobby';
import type { RaceSettings } from '../src/net/protocol';
import { createFakePeer, FakePeer, memoryBus } from './helpers/fake-net';

const SETTINGS: RaceSettings = { track: 'coastal', powerUps: true, difficulty: 'normal', laps: 3 };

describe('Lobby', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakePeer.all = [];
  });
  afterEach(() => vi.useRealTimers());

  async function pair(hostColor = 1, guestColor = 5) {
    const bus = memoryBus();
    const opts = { transport: bus.factory, iceServers: [], createPeer: createFakePeer };
    const hc = Connection.host(opts);
    const hostMe = { name: 'H', driver: 'dragon' as const, color: hostColor };
    const host = new Lobby(new GameLink(hc, () => hostMe), 'host', hostMe, SETTINGS, () => 0.5);
    await vi.advanceTimersByTimeAsync(700);
    const gc = Connection.join(hc.code, opts);
    const guestMe = { name: 'G', driver: 'witch' as const, color: guestColor };
    // The guest starts with other settings: the host's win.
    const guest = new Lobby(new GameLink(gc, () => guestMe), 'guest', guestMe, {
      ...SETTINGS,
      track: 'neon',
    });
    await vi.advanceTimersByTimeAsync(200);
    return { host, guest };
  }

  it("the guest adopts the host's settings on connect", async () => {
    const { guest } = await pair();
    expect(guest.settings).toEqual(SETTINGS);
  });

  it('the guest cannot change settings or start; the host cannot fake "ready"', async () => {
    const { host, guest } = await pair();
    guest.setSettings({ track: 'neon' });
    expect(guest.settings.track).toBe('coastal');
    expect(guest.start()).toBe(false);
    host.setReady(true);
    expect(host.guestReady).toBe(false);
    expect(host.start()).toBe(false);
  });

  it('a peer cannot push settings to the host or start the host', async () => {
    const { host, guest } = await pair();
    guest.link.send({ t: 'settings', settings: { ...SETTINGS, track: 'neon' } });
    guest.link.send({ t: 'start', delay: 0, seed: 1, slots: { host: 0, guest: 1 } });
    await vi.advanceTimersByTimeAsync(5);
    expect(host.settings.track).toBe('coastal');
    expect(host.started).toBeNull();
  });

  it('start: both sides get the same settings, seed and slots, once', async () => {
    const { host, guest } = await pair();
    const hs = vi.fn();
    const gs = vi.fn();
    host.onStart(hs);
    guest.onStart(gs);
    guest.setReady(true);
    await vi.advanceTimersByTimeAsync(5);
    expect(host.start(1000)).toBe(true);
    expect(host.start(1000)).toBe(false); // already started
    await vi.advanceTimersByTimeAsync(5);
    expect(hs).toHaveBeenCalledTimes(1);
    expect(gs).toHaveBeenCalledTimes(1);
    expect(gs.mock.calls[0][0]).toEqual(hs.mock.calls[0][0]);
    expect(hs.mock.calls[0][0]).toEqual({
      settings: SETTINGS,
      seed: 2 ** 31,
      slots: { host: 0, guest: 1 },
      delay: 1000,
    });
    // No changes after the start.
    host.setSettings({ track: 'neon' });
    expect(host.settings.track).toBe('coastal');
  });

  it('colour clash: only the guest changes colour, and the host learns it', async () => {
    const { host, guest } = await pair(6, 6);
    await vi.advanceTimersByTimeAsync(5);
    expect(host.me.color).toBe(6);
    expect(guest.me.color).toBe(otherColor(6));
    expect(host.friend!.color).toBe(guest.me.color);
    expect(otherColor(7)).toBe(0);
  });
});

describe('Lobby rematch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakePeer.all = [];
  });
  afterEach(() => vi.useRealTimers());

  it('works several times in a row, with a track change each time', async () => {
    const bus = memoryBus();
    const opts = { transport: bus.factory, iceServers: [], createPeer: createFakePeer };
    const hc = Connection.host(opts);
    const hostMe = { name: 'H', driver: 'dragon' as const, color: 1 };
    const host = new Lobby(new GameLink(hc, () => hostMe), 'host', hostMe, SETTINGS);
    await vi.advanceTimersByTimeAsync(700);
    const gc = Connection.join(hc.code, opts);
    const guestMe = { name: 'G', driver: 'witch' as const, color: 5 };
    const guest = new Lobby(new GameLink(gc, () => guestMe), 'guest', guestMe, SETTINGS);
    await vi.advanceTimersByTimeAsync(200);
    const starts: string[] = [];
    guest.onStart((s) => starts.push(s.settings.track));

    const tracks = ['coastal', 'neon', 'coastal', 'neon'] as const;
    for (let round = 0; round < tracks.length; round++) {
      if (round > 0) {
        // Results screen: the host comes back first and changes the track…
        host.rematch();
        await vi.advanceTimersByTimeAsync(5);
        expect(host.friendHere).toBe(false);
        host.setSettings({ track: tracks[round] });
        expect(host.canStart).toBe(false);
        // …the guest presses Rematch too, sees the new track, and gets ready.
        guest.rematch();
        await vi.advanceTimersByTimeAsync(5);
        expect(host.friendHere).toBe(true);
        expect(guest.friendHere).toBe(true);
      }
      expect(guest.settings.track).toBe(tracks[round]);
      guest.setReady(true);
      await vi.advanceTimersByTimeAsync(5);
      expect(host.start()).toBe(true);
      await vi.advanceTimersByTimeAsync(5);
    }
    expect(starts).toEqual([...tracks]);
  });

  it('the guest can get ready before the host is back; the host can start once back', async () => {
    const bus = memoryBus();
    const opts = { transport: bus.factory, iceServers: [], createPeer: createFakePeer };
    const hc = Connection.host(opts);
    const host = new Lobby(
      new GameLink(hc, () => ({ name: 'H', driver: 'dragon' as const, color: 1 })),
      'host',
      { name: 'H', driver: 'dragon' as const, color: 1 },
      SETTINGS,
    );
    await vi.advanceTimersByTimeAsync(700);
    const gc = Connection.join(hc.code, opts);
    const guest = new Lobby(
      new GameLink(gc, () => ({ name: 'G', driver: 'witch' as const, color: 5 })),
      'guest',
      { name: 'G', driver: 'witch' as const, color: 5 },
      SETTINGS,
    );
    await vi.advanceTimersByTimeAsync(200);
    guest.setReady(true);
    await vi.advanceTimersByTimeAsync(5);
    host.start();
    await vi.advanceTimersByTimeAsync(5);
    guest.rematch();
    guest.setReady(true);
    await vi.advanceTimersByTimeAsync(5);
    expect(host.canStart).toBe(false); // host still on the results screen
    host.rematch();
    expect(host.canStart).toBe(true);
    expect(host.start()).toBe(true);
  });
});
