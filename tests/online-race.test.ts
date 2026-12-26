// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onlineLineup } from '../src/app';
import { autopilot } from '../src/game/autopilot';
import type { ItemKind } from '../src/game/items';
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

const HOST = { name: 'Ala', driver: 'jukac' as const, color: 0 };
const GUEST = { name: 'Olek', driver: 'goat' as const, color: 3 };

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
      racers: onlineLineup(
        role,
        role === 'host' ? HOST : GUEST,
        role === 'host' ? GUEST : HOST,
        mulberry32(9),
      ),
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
        // (Changing places with somebody is a jump, of course.)
        const moved = viewer(slot).items.effects(`s${slot}`).moved > viewer(slot).raceTime;
        const prev = moved ? null : prevShown[slot];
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

  it('every power-up looks the same on both screens', async () => {
    const { host, guest } = await onlineRace({ guestItems: false });
    while (guest.raceTime < 8 || host.raceTime < 8) tick(host, guest);
    const run = (seconds: number, each?: () => void) => {
      for (let i = 0; i < seconds / SIM_DT; i++) {
        tick(host, guest);
        each?.();
      }
    };
    /** The guest gets this item, and presses the button once. */
    const fire = (kind: ItemKind) => {
      guest.items.held.set('s1', { kind, readyAt: 0 });
      let down = true;
      const read = guestButton;
      guestButton = () => down;
      tick(host, guest);
      down = false;
      guestButton = read;
    };
    let guestButton = () => false;
    (guest as unknown as { opts: { readInput: () => unknown } }).opts.readInput = () => ({
      ...autopilot(guest.player!.kart, guest.track),
      item: guestButton(),
      pause: false,
    });
    for (const kind of ['bubble', 'ghost', 'magnet', 'spring'] as const) {
      fire(kind);
      run(0.3);
      const what = kind === 'spring' ? 'aloft' : kind;
      expect(host.items.effects('s1')[what], kind).toBeGreaterThan(host.raceTime);
      run(6);
    }
    for (const [kind, list] of [
      ['decoy', 'decoys'],
      ['ramp', 'ramps'],
      ['boomerang', 'boomerangs'],
    ] as const) {
      fire(kind);
      const mine = guest.items[list].at(-1)!;
      expect(mine.owner).toBe('s1');
      run(0.2);
      const theirs = host.items[list].find((o) => o.id === mine.id)!;
      expect(theirs, kind).toBeDefined();
      if (kind !== 'boomerang') expect(theirs).toMatchObject({ x: mine.x, z: mine.z });
      run(3);
    }
    host.dispose();
    guest.dispose();
  });

  it('two karts change places across the network, laps and all', async () => {
    const { host, guest } = await onlineRace({ guestItems: false });
    while (host.raceTime < 12) tick(host, guest);
    // Whoever is behind takes the place of whoever is right in front.
    const order = [0, 1].sort(
      (a, b) => host.racers[a].progress.distance - host.racers[b].progress.distance,
    );
    const [rear, front] = order;
    const sessionOf = (slot: number) => (slot === 1 ? guest : host);
    const at = (slot: number) => ({ ...sessionOf(slot).racers[slot].kart });
    for (const s of [host, guest]) {
      s.items.swaps.push({
        id: 7,
        owner: `s${rear}`,
        target: `s${front}`,
        at: s.raceTime + 0.5,
      });
    }
    let before = { rear: at(rear), front: at(front) };
    const events: string[] = [];
    for (let i = 0; i < 1.2 / SIM_DT; i++) {
      if (!events.length) before = { rear: at(rear), front: at(front) };
      tick(host, guest);
      for (const s of [host, guest])
        for (const e of s.itemEvents) if (e.type === 'swap') events.push(e.racer);
    }
    expect(events).toEqual([`s${front}`, `s${front}`]);
    const gapBefore = host.track.deltaS(before.front.s, before.rear.s);
    const gapAfter = host.track.deltaS(at(front).s, at(rear).s);
    expect(gapBefore).toBeGreaterThan(0);
    expect(gapAfter).toBeLessThan(0);
    // Both devices agree on who is ahead now.
    for (const s of [host, guest])
      expect(s.racers[rear].progress.distance).toBeGreaterThan(s.racers[front].progress.distance);
    host.dispose();
    guest.dispose();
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

describe('closing the tab', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('mid-race: the friend is told at once (not after the silence timeout)', async () => {
    const { host, guest, links } = await onlineRace({ laps: 1, powerUps: false });
    for (let i = 0; i < 2 / SIM_DT; i++) tick(host, guest);
    expect(guest.netLost).toBe(false);
    // One window stands for both tabs here, and the host's link listens first: its pagehide
    // plays the tab that closes, and the guest is the friend left behind.
    const sent = vi.spyOn(links.hl, 'send');
    window.dispatchEvent(new Event('pagehide'));
    expect(sent).toHaveBeenCalledWith({ t: 'leave' });
    expect(links.hl.conn.status).toBe('closed');
    await vi.advanceTimersByTimeAsync(100);
    expect(links.gl.peerLeft || links.gl.conn.status === 'closed').toBe(true);
    // Well within the silence timeout, the friend's race knows the host is gone.
    guest.step(SIM_DT);
    expect(guest.netLost).toBe(true);
  });

  it('a closed link stops listening for pagehide', async () => {
    const { links } = await onlineRace({ laps: 1, powerUps: false });
    const off = vi.spyOn(window, 'removeEventListener');
    links.gl.conn.close();
    expect(off).toHaveBeenCalledWith('pagehide', expect.any(Function));
    off.mockRestore();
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
    const h = onlineLineup('host', HOST, GUEST, mulberry32(3));
    const g = onlineLineup('guest', GUEST, HOST, mulberry32(3));
    const strip = (l: typeof h) =>
      l.map(({ id, name, driver, color, human }) => ({ id, name, driver, color, human }));
    expect(strip(g)).toEqual(strip(h));
    expect(h.map((r) => r.control)).toEqual(['player', 'remote', 'ai', 'ai']);
    expect(g.map((r) => r.control)).toEqual(['remote', 'player', 'remote', 'remote']);
    // Everyone keeps their driver; four different drivers and colours.
    expect(h.slice(0, 2).map((r) => r.driver)).toEqual(['jukac', 'goat']);
    expect(new Set(h.map((r) => r.driver)).size).toBe(4);
    expect(new Set(h.map((r) => r.color)).size).toBe(4);
  });
});

describe('disconnects', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakePeer.all = [];
    const rnd = mulberry32(5);
    FakeChannel.conditions = { latency: () => 30 + rnd() * 20, loss: 0.02, rnd };
  });
  afterEach(() => {
    FakeChannel.conditions = null;
    vi.useRealTimers();
  });

  const run = (host: RaceSession, guest: RaceSession, seconds: number) => {
    for (let i = 0; i < seconds / SIM_DT; i++) tick(host, guest);
  };
  const banner = (s: RaceSession) =>
    (s as unknown as { overlay: HTMLElement }).overlay.querySelector('.net-banner')?.textContent;
  const raceToEnd = (s: RaceSession) => {
    for (let i = 0; i < 200 / SIM_DT && s.phase !== 'results'; i++) {
      s.step(SIM_DT);
      vi.advanceTimersByTime(1000 * SIM_DT);
    }
  };

  it('guest drops mid-race: the host races on, the guest is removed and marked DNF', async () => {
    const { host, guest, links } = await onlineRace({ laps: 1 });
    run(host, guest, 10);
    links.gl.conn.close(); // the guest closes the tab
    vi.advanceTimersByTime(100);
    host.step(SIM_DT);
    expect(host.netLost).toBe(true);
    expect(banner(host)).toBe('Znajomy się rozłączył.');
    const olek = host.racers[1];
    expect(olek.gone).toBe(true);
    // Bots keep racing on the host as before.
    raceToEnd(host);
    expect(host.phase).toBe('results');
    const rows = host.results();
    expect(rows.at(-1)).toMatchObject({ name: 'Olek', time: null });
    expect(rows.find((r) => r.name === 'Ala')!.time).toBeGreaterThan(30);
    // No rematch without a friend.
    const screen = (host as unknown as { overlay: HTMLElement }).overlay;
    expect(screen.textContent).not.toContain('Rewanż');
  });

  it('host drops mid-race: the guest takes over the bots from where they were and finishes', async () => {
    const { host, guest, links } = await onlineRace({ laps: 2 });
    run(host, guest, 50); // into lap 2
    const botBefore = guest.racers.slice(2).map((r) => ({ x: r.kart.x, z: r.kart.z }));
    links.hl.conn.close(); // the host closes the tab
    vi.advanceTimersByTime(100);
    guest.step(SIM_DT);
    expect(guest.netLost).toBe(true);
    expect(banner(guest)).toBe('Znajomy się rozłączył.');
    expect(guest.racers[0].gone).toBe(true);
    expect(guest.racers.slice(2).map((r) => r.setup.control)).toEqual(['ai', 'ai']);
    // The bots continue from their last known positions (no jump) and keep driving.
    guest.racers.slice(2).forEach((r, i) => {
      expect(Math.hypot(r.kart.x - botBefore[i].x, r.kart.z - botBefore[i].z)).toBeLessThan(2);
    });
    for (let i = 0; i < 3 / SIM_DT; i++) guest.step(SIM_DT);
    guest.racers.slice(2).forEach((r, i) => {
      expect(Math.hypot(r.kart.x - botBefore[i].x, r.kart.z - botBefore[i].z)).toBeGreaterThan(20);
    });
    // The guest now decides when the race ends.
    raceToEnd(guest);
    expect(guest.phase).toBe('results');
    const rows = guest.results();
    expect(rows.at(-1)).toMatchObject({ name: 'Ala', time: null });
    expect(rows.find((r) => r.name === 'Olek')!.time).toBeGreaterThan(30);
    expect(rows).toHaveLength(4);
    // Taken-over bots keep honest lap times (the lap they were in counts from its real start).
    for (const r of guest.racers.slice(2)) {
      if (r.progress.bestLap !== null) expect(r.progress.bestLap).toBeGreaterThan(30);
    }
  });

  it('a silent friend (nothing for 5 s) counts as disconnected, on both sides', async () => {
    const { host, guest, links } = await onlineRace({ laps: 2 });
    run(host, guest, 6);
    // The guest's game freezes completely (no states, no pings) while the host goes on.
    for (let i = 0; i < 4.5 / SIM_DT; i++) {
      host.step(SIM_DT);
      vi.advanceTimersByTime(1000 * SIM_DT);
    }
    expect(host.netLost).toBe(false);
    for (let i = 0; i < 1 / SIM_DT; i++) {
      host.step(SIM_DT);
      vi.advanceTimersByTime(1000 * SIM_DT);
    }
    expect(host.netLost).toBe(true);
    // The host closed the connection, so the guest sees it too when it wakes up.
    expect(links.gl.conn.status).toBe('closed');
    guest.step(SIM_DT);
    expect(guest.netLost).toBe(true);
  });

  it('online, time spent in a hidden tab still counts on the race clock', async () => {
    const { host, guest } = await onlineRace({ laps: 1 });
    run(host, guest, 5);
    const before = guest.clock;
    guest.frame(10); // first frame after 10 s in the background
    expect(guest.clock - before).toBeGreaterThan(9.9);
  });

  it('a disconnect on the results screen removes Rematch and says why', async () => {
    const rematches: string[] = [];
    const { host, guest, links } = await onlineRace({ laps: 1 });
    (host as unknown as { opts: { onRematch: () => void } }).opts.onRematch = () =>
      rematches.push('host');
    let i = 0;
    while ((host.phase !== 'results' || guest.phase !== 'results') && i++ < 120 / SIM_DT) {
      tick(host, guest);
    }
    const screen = (host as unknown as { overlay: HTMLElement }).overlay;
    const rematch = () =>
      [...screen.querySelectorAll<HTMLButtonElement>('.screen button')].find(
        (b) => b.textContent === 'Rewanż',
      );
    expect(rematch()).toBeTruthy();
    links.gl.conn.close();
    vi.advanceTimersByTime(100);
    host.step(SIM_DT);
    expect(rematch()).toBeUndefined();
    expect(screen.querySelector('.result-notes')!.textContent).toBe('Znajomy się rozłączył.');
  });
});

describe('silence detection', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakePeer.all = [];
    // Messages take real (timer) time, so they arrive while the sessions step.
    FakeChannel.conditions = { latency: () => 40, loss: 0, rnd: Math.random };
  });
  afterEach(() => {
    FakeChannel.conditions = null;
    vi.useRealTimers();
  });

  it('gives a friend who is still loading the race longer than 5 s', async () => {
    const { host, guest } = await onlineRace({ laps: 1 });
    // The guest's device is still building its race (no kart states yet): 15 s pass.
    for (let i = 0; i < 15 / SIM_DT; i++) {
      host.step(SIM_DT);
      vi.advanceTimersByTime(1000 * SIM_DT);
    }
    expect(host.netLost).toBe(false);
    // Once its race runs (past the countdown), the usual 5 s silence rule applies.
    for (let i = 0; i < 4 / SIM_DT; i++) tick(host, guest);
    for (let i = 0; i < 5.5 / SIM_DT; i++) {
      host.step(SIM_DT);
      vi.advanceTimersByTime(1000 * SIM_DT);
    }
    expect(host.netLost).toBe(true);
  });

  it('a friend who freezes drawing its first frames (after its first kart state) is waited for', async () => {
    const { host, guest } = await onlineRace({ laps: 1 });
    // The guest steps a few times and sends its first states...
    for (let i = 0; i < 1.5 / SIM_DT; i++) tick(host, guest);
    // ...then freezes for 11 s on its first frames (shaders, textures on a slow device).
    for (let i = 0; i < 11 / SIM_DT; i++) {
      host.step(SIM_DT);
      vi.advanceTimersByTime(1000 * SIM_DT);
    }
    expect(host.netLost).toBe(false);
    // It comes back and the race goes on.
    for (let i = 0; i < 5 / SIM_DT; i++) tick(host, guest);
    expect(host.netLost).toBe(false);
    expect(guest.netLost).toBe(false);
  });

  it('a friend whose page is closed while it is still loading is not waited for that long', async () => {
    const { host, guest, links } = await onlineRace({});
    for (let t = 0; t < 2; t += SIM_DT) tick(host, guest);
    // The host's page is killed, too busy to say goodbye; ICE notices some seconds later.
    const wait = (s: number) => {
      for (let t = 0; t < s; t += SIM_DT) {
        guest.step(SIM_DT);
        vi.advanceTimersByTime(1000 * SIM_DT);
      }
    };
    wait(4);
    expect(guest.netLost).toBe(false);
    const [, pc] = FakePeer.all;
    pc.connectionState = 'disconnected';
    expect(links.gl.conn.unreachable).toBe(true);
    // Not at the first sign: a hiccup of the network looks the same.
    wait(0.5);
    expect(guest.netLost).toBe(false);
    wait(1);
    expect(guest.netLost).toBe(true);
    host.dispose();
    guest.dispose();
  });

  it('a friend whose race never starts is gone after the grace period', async () => {
    const { host } = await onlineRace({ laps: 1 });
    for (let i = 0; i < 19 / SIM_DT; i++) {
      host.step(SIM_DT);
      vi.advanceTimersByTime(1000 * SIM_DT);
    }
    expect(host.netLost).toBe(false);
    for (let i = 0; i < 1.5 / SIM_DT; i++) {
      host.step(SIM_DT);
      vi.advanceTimersByTime(1000 * SIM_DT);
    }
    expect(host.netLost).toBe(true);
  });

  it('does not blame the friend when *we* were frozen (messages still queued)', async () => {
    const { host, guest, links } = await onlineRace({ laps: 1 });
    for (let i = 0; i < 4 / SIM_DT; i++) tick(host, guest);
    const net = (host as unknown as { net: LinkRaceNet }).net;
    // Our tab freezes for 8 s (e.g. a long main-thread task): no checks, no message handling.
    vi.setSystemTime(Date.now() + 8000);
    expect(net.lost).toBe(false);
    host.step(SIM_DT);
    expect(host.netLost).toBe(false);
    // Afterwards messages flow again and all is well.
    for (let i = 0; i < 2 / SIM_DT; i++) tick(host, guest);
    expect(host.netLost).toBe(false);
    expect(links.hl.conn.status).toBe('connected');
  });
});
