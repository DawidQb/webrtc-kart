// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onlineLineup } from '../src/app';
import { autopilot } from '../src/game/autopilot';
import { NO_INPUT } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { DNF_TIMEOUT, RaceSession } from '../src/game/session';
import type { RenderContext } from '../src/game/renderer';
import { Connection } from '../src/net/connection';
import { GameLink } from '../src/net/link';
import { LinkRaceNet } from '../src/net/race-net';
import { mulberry32 } from '../src/util/rng';
import { createFakePeer, FakeChannel, FakePeer, memoryBus } from './helpers/fake-net';

function fakeRender(): RenderContext {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: { render() {}, dispose() {} } as unknown as THREE.WebGLRenderer,
    dispose() {},
  };
}

const HOST = { name: 'Ala', color: 0 };
const GUEST = { name: 'Olek', color: 3 };

/** Host and guest sessions over the real Connection → GameLink → LinkRaceNet stack. */
async function onlineRace(opts: {
  laps?: number;
  powerUps?: boolean;
  /** Guest input; defaults to the autopilot. */
  guestDrives?: (s: RaceSession) => ReturnType<typeof autopilot> & { item: boolean };
  guestItems?: boolean;
}) {
  const bus = memoryBus();
  const netOpts = { transport: bus.factory, iceServers: [], createPeer: createFakePeer };
  const hc = Connection.host(netOpts);
  const hl = new GameLink(hc, () => HOST);
  await vi.advanceTimersByTimeAsync(700);
  const gc = Connection.join(hc.code, netOpts);
  const gl = new GameLink(gc, () => GUEST);
  await vi.advanceTimersByTimeAsync(1000);
  expect(hl.ready && gl.ready).toBe(true);

  const seed = 1234;
  const make = (role: 'host' | 'guest', link: GameLink, quit: () => void) => {
    let step = 0;
    const s: RaceSession = new RaceSession(document.createElement('div'), fakeRender(), {
      trackId: 'coastal',
      difficulty: 'normal',
      powerUps: opts.powerUps ?? true,
      laps: opts.laps ?? 3,
      random: mulberry32(seed),
      racers: onlineLineup(role, role === 'host' ? HOST : GUEST, role === 'host' ? GUEST : HOST),
      net: new LinkRaceNet(link, role),
      onQuit: quit,
      readInput: () => {
        step++;
        const pl = s.player!;
        if (role === 'guest' && opts.guestDrives) return { ...opts.guestDrives(s), pause: false };
        const a = autopilot(pl.kart, s.track);
        // The guest fires its items now and then, so item use crosses the network both ways.
        const item = role === 'guest' && (opts.guestItems ?? true) && step % 90 < 3;
        return { ...a, item, pause: false };
      },
    });
    return s;
  };
  const quits = { host: 0, guest: 0 };
  const host = make('host', hl, () => quits.host++);
  // The guest's countdown starts a little later (the start message travels).
  await vi.advanceTimersByTimeAsync(30);
  const guest = make('guest', gl, () => quits.guest++);
  return { host, guest, quits, links: { hl, gl } };
}

/** Advance both sessions in real time (and deliver the network messages in between). */
function tick(host: RaceSession, guest: RaceSession) {
  host.step(SIM_DT);
  guest.step(SIM_DT);
  vi.advanceTimersByTime(1000 * SIM_DT);
}

describe('online race', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakePeer.all = [];
    // A decent internet connection: 30–60 ms one way, 3% of state packets lost.
    const rnd = mulberry32(99);
    FakeChannel.conditions = { latency: () => 30 + rnd() * 30, loss: 0.03, rnd };
  });
  afterEach(() => {
    FakeChannel.conditions = null;
    vi.useRealTimers();
  });

  it('a full 3-lap race looks consistent on both screens and ends with identical results', async () => {
    const { host, guest } = await onlineRace({});
    // Same grid on both devices (seeded), same lineup.
    expect(guest.racers.map((r) => [r.setup.id, r.setup.name])).toEqual(
      host.racers.map((r) => [r.setup.id, r.setup.name]),
    );
    host.racers.forEach((r, i) => {
      expect(guest.racers[i].kart.x).toBeCloseTo(r.kart.x, 3);
      expect(guest.racers[i].kart.z).toBeCloseTo(r.kart.z, 3);
    });
    expect(host.racers.map((r) => r.setup.control)).toEqual(['player', 'remote', 'ai', 'ai']);
    expect(guest.racers.map((r) => r.setup.control)).toEqual([
      'remote',
      'player',
      'remote',
      'remote',
    ]);

    // History of every kart as simulated by its owner, to check what the other side shows.
    const owner = (slot: number) => (slot === 1 ? guest : host);
    const viewer = (slot: number) => (slot === 1 ? host : guest);
    const hist: { t: number; x: number; z: number }[][] = [[], [], [], []];
    let worst = 0;
    let maxJump = 0;
    const prevShown: ({ x: number; z: number } | null)[] = [null, null, null, null];
    const itemsSeen = { hostRemote: 0, guestRemote: 0 };
    let slickMismatchSteps = 0;
    let steps = 0;

    while ((host.phase !== 'results' || guest.phase !== 'results') && steps < 260 / SIM_DT) {
      tick(host, guest);
      steps++;
      for (let slot = 0; slot < 4; slot++) {
        const k = owner(slot).racers[slot].kart;
        const t = owner(slot).clock;
        hist[slot].push({ t, x: k.x, z: k.z });
        if (hist[slot].length > 120) hist[slot].shift();
        if (host.phase === 'countdown' || owner(slot).racers[slot].progress.finished) continue;
        // The remote view must lie on the owner's recent path (it is ~0.1–0.2 s behind).
        const shown = viewer(slot).racers[slot].kart;
        let best = Infinity;
        for (const h of hist[slot]) best = Math.min(best, Math.hypot(h.x - shown.x, h.z - shown.z));
        worst = Math.max(worst, best);
        const prev = prevShown[slot];
        if (prev) maxJump = Math.max(maxJump, Math.hypot(shown.x - prev.x, shown.z - prev.z));
        prevShown[slot] = { x: shown.x, z: shown.z };
      }
      for (const e of host.itemEvents) if (e.racer === 's1') itemsSeen.hostRemote++;
      for (const e of guest.itemEvents) if (e.racer !== 's1') itemsSeen.guestRemote++;
      const hs = host.items.slicks
        .map((o) => o.id)
        .sort()
        .join();
      const gs = guest.items.slicks
        .map((o) => o.id)
        .sort()
        .join();
      if (hs !== gs) slickMismatchSteps++;
      else slickMismatchSteps = 0;
      // Slicks may differ only briefly (while an event is in flight).
      expect(slickMismatchSteps).toBeLessThan(0.5 / SIM_DT);
    }

    expect(host.phase).toBe('results');
    expect(guest.phase).toBe('results');
    // Remote karts track the owner's path closely and move smoothly (no teleporting).
    expect(worst).toBeLessThan(0.5);
    expect(maxJump).toBeLessThan(1);
    // Items crossed the network both ways.
    expect(itemsSeen.hostRemote).toBeGreaterThan(0);
    expect(itemsSeen.guestRemote).toBeGreaterThan(0);

    // Identical final results on both screens, both humans finished with real times.
    const strip = (rows: ReturnType<RaceSession['results']>) =>
      rows.map((r) => ({ name: r.name, time: r.time, bestLap: r.bestLap }));
    expect(strip(guest.results())).toEqual(strip(host.results()));
    const rows = host.results();
    for (const name of ['Ala', 'Olek']) {
      expect(rows.find((r) => r.name === name)!.time).toBeGreaterThan(90);
    }
    // Each side marks its own player.
    expect(host.results().find((r) => r.isPlayer)!.name).toBe('Ala');
    expect(guest.results().find((r) => r.isPlayer)!.name).toBe('Olek');
  });

  it('results come 30 s after the first human finishes; the other is marked DNF', async () => {
    // The guest just sits on the grid.
    const { host, guest } = await onlineRace({
      laps: 1,
      powerUps: false,
      guestDrives: () => ({ ...NO_INPUT, item: false }),
    });
    let steps = 0;
    let hostDoneAt: number | null = null;
    while (host.phase !== 'results' && steps < 120 / SIM_DT) {
      tick(host, guest);
      steps++;
      if (hostDoneAt === null && host.player!.progress.finished) hostDoneAt = host.clock;
    }
    for (let i = 0; i < 30; i++) tick(host, guest);
    expect(hostDoneAt).not.toBeNull();
    expect(host.clock - hostDoneAt!).toBeGreaterThanOrEqual(DNF_TIMEOUT);
    expect(host.clock - hostDoneAt!).toBeLessThan(DNF_TIMEOUT + 1);
    expect(guest.phase).toBe('results');
    const olek = guest.results().find((r) => r.name === 'Olek')!;
    expect(olek.time).toBeNull(); // DNF
    expect(guest.results().map((r) => r.name)).toEqual(host.results().map((r) => r.name));
    // No "Race again" online; only back to the menu.
    expect(guest.racers.length).toBe(4);
  });

  it('Esc online opens "Leave race" without pausing; leaving tells the other player', async () => {
    let esc = false;
    const { host, guest, quits, links } = await onlineRace({ laps: 1, powerUps: false });
    let hostLeft = 0;
    links.hl.on('leave', () => hostLeft++);
    for (let i = 0; i < 4 / SIM_DT; i++) tick(host, guest);
    // Press Esc on the guest via the input override.
    const g = guest as unknown as { opts: { readInput: () => object } };
    const orig = g.opts.readInput;
    g.opts.readInput = () => ({ ...orig(), pause: esc });
    esc = true;
    tick(host, guest);
    esc = false;
    const root = (guest as unknown as { overlay: HTMLElement }).overlay;
    expect(root.querySelector('.screen.leave h2')!.textContent).toBe('Opuścić wyścig?');
    expect(guest.paused).toBe(false);
    const x = guest.player!.kart.x;
    for (let i = 0; i < 30; i++) tick(host, guest);
    expect(guest.player!.kart.x).not.toBeCloseTo(x, 1); // still racing
    [...root.querySelectorAll<HTMLButtonElement>('.screen.leave button')]
      .find((b) => b.textContent === 'Opuść wyścig')!
      .click();
    expect(quits.guest).toBe(1);
    vi.advanceTimersByTime(200);
    expect(hostLeft).toBe(1);
  });
});

describe('online race on a bad connection', () => {
  afterEach(() => {
    FakeChannel.conditions = null;
    vi.useRealTimers();
  });

  it('stays smooth and consistent with 150–250 ms latency and 10% loss', async () => {
    vi.useFakeTimers();
    FakePeer.all = [];
    const rnd = mulberry32(7);
    FakeChannel.conditions = { latency: () => 150 + rnd() * 100, loss: 0.1, rnd };
    const { host, guest } = await onlineRace({ laps: 1 });
    let worst = 0;
    let maxJump = 0;
    let prev: { x: number; z: number } | null = null;
    const hist: { x: number; z: number }[] = [];
    let steps = 0;
    while ((host.phase !== 'results' || guest.phase !== 'results') && steps < 120 / SIM_DT) {
      tick(host, guest);
      steps++;
      const own = host.racers[0].kart;
      hist.push({ x: own.x, z: own.z });
      if (hist.length > 60) hist.shift();
      if (host.phase === 'countdown' || host.racers[0].progress.finished) continue;
      const shown = guest.racers[0].kart;
      let best = Infinity;
      for (const h of hist) best = Math.min(best, Math.hypot(h.x - shown.x, h.z - shown.z));
      worst = Math.max(worst, best);
      if (prev) maxJump = Math.max(maxJump, Math.hypot(shown.x - prev.x, shown.z - prev.z));
      prev = { x: shown.x, z: shown.z };
    }
    expect(guest.phase).toBe('results');
    expect(worst).toBeLessThan(1);
    expect(maxJump).toBeLessThan(1.2);
    const names = (s: RaceSession) => s.results().map((r) => [r.name, r.time]);
    expect(names(guest)).toEqual(names(host));
  });
});

describe('onlineLineup', () => {
  it('is identical on both devices apart from who is "player"', () => {
    const h = onlineLineup('host', HOST, GUEST);
    const g = onlineLineup('guest', GUEST, HOST);
    const strip = (l: typeof h) =>
      l.map(({ id, name, color, human }) => ({ id, name, color, human }));
    expect(strip(g)).toEqual(strip(h));
    expect(h.map((r) => r.control)).toEqual(['player', 'remote', 'ai', 'ai']);
    expect(g.map((r) => r.control)).toEqual(['remote', 'player', 'remote', 'remote']);
    // Four different colours.
    expect(new Set(h.map((r) => r.color)).size).toBe(4);
  });
});
