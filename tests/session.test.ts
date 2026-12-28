// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autopilot } from '../src/game/autopilot';
import { NO_INPUT } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { RaceSession } from '../src/game/session';
import type { RenderContext } from '../src/game/renderer';
import { mulberry32 } from '../src/util/rng';

function fakeRender(): RenderContext {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    renderer: { render() {}, dispose() {} } as unknown as THREE.WebGLRenderer,
    dispose() {},
  };
}

function makeSession(opts: { pause?: () => boolean } = {}) {
  const root = document.createElement('div');
  let quit = 0;
  const session: RaceSession = new RaceSession(root, fakeRender(), {
    trackId: 'coastal',
    random: mulberry32(1),
    racers: [
      { id: 'me', name: 'Me', color: 0xff0000, control: 'player' },
      { id: 'b1', name: 'Bolek', color: 0x00ff00, control: 'ai' },
      { id: 'b2', name: 'Zenek', color: 0x0000ff, control: 'ai' },
    ],
    onQuit: () => quit++,
    readInput: () => ({
      ...(session?.player ? autopilot(session.player.kart, session.track) : NO_INPUT),
      pause: opts.pause?.() ?? false,
    }),
  });
  return { root, session, quits: () => quit };
}

describe('RaceSession', () => {
  it('holds karts still during the countdown', () => {
    const { session } = makeSession();
    const x0 = session.racers.map((r) => r.kart.x);
    for (let i = 0; i < 2.5 / SIM_DT; i++) session.step(SIM_DT);
    expect(session.phase).toBe('countdown');
    session.racers.forEach((r, i) => expect(r.kart.x).toBeCloseTo(x0[i], 3));
    for (let i = 0; i < 1 / SIM_DT; i++) session.step(SIM_DT);
    expect(session.phase).toBe('racing');
  });

  it('places racers on distinct grid slots', () => {
    const { session } = makeSession();
    const pos = session.racers.map((r) => `${r.kart.x.toFixed(1)},${r.kart.z.toFixed(1)}`);
    expect(new Set(pos).size).toBe(3);
  });

  it('runs a full 3-lap race to the results screen', () => {
    const { root, session } = makeSession();
    let steps = 0;
    while (session.phase !== 'results' && steps < 240 / SIM_DT) {
      session.step(SIM_DT);
      steps++;
    }
    expect(session.phase).toBe('results');
    const rows = session.results();
    expect(rows).toHaveLength(3);
    const me = rows.find((r) => r.isPlayer)!;
    expect(me.time).not.toBeNull();
    expect(me.bestLap).toBeGreaterThan(30);
    expect(root.querySelectorAll('table.results tbody tr')).toHaveLength(3);
    // Finished times are ordered.
    const times = rows.map((r) => r.time).filter((x): x is number => x !== null);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it('pauses and resumes with the pause key, freezing the simulation', () => {
    let pressing = false;
    const { root, session } = makeSession({ pause: () => pressing });
    for (let i = 0; i < 4 / SIM_DT; i++) session.step(SIM_DT);
    pressing = true;
    session.step(SIM_DT);
    pressing = false;
    expect(session.paused).toBe(true);
    expect(root.querySelector('.screen.pause')).not.toBeNull();
    const t = session.raceTime;
    for (let i = 0; i < 60; i++) session.step(SIM_DT);
    expect(session.raceTime).toBe(t);
    pressing = true;
    session.step(SIM_DT);
    expect(session.paused).toBe(false);
    expect(root.querySelector('.screen.pause')).toBeNull();
  });

  it('restart resets the race and quit calls back', () => {
    const { root, session, quits } = makeSession();
    for (let i = 0; i < 6 / SIM_DT; i++) session.step(SIM_DT);
    session.togglePause();
    const buttons = root.querySelectorAll<HTMLButtonElement>('.screen.pause .btn');
    buttons[1].click(); // restart
    expect(session.phase).toBe('countdown');
    expect(session.raceTime).toBe(0);
    session.togglePause();
    root.querySelectorAll<HTMLButtonElement>('.screen.pause .btn')[2].click(); // quit
    expect(quits()).toBe(1);
  });

  it('cleans up the scene and DOM on dispose', () => {
    const { root, session } = makeSession();
    session.dispose();
    expect(root.querySelector('.session')).toBeNull();
  });
});

describe('RaceSession grid ranking', () => {
  it('ranks racers by grid position already during the countdown', () => {
    const { session } = makeSession();
    session.step(SIM_DT);
    const d = session.racers.map((r) => r.progress.distance);
    expect(new Set(d.map((x) => x.toFixed(1))).size).toBe(3);
    expect(Math.max(...d)).toBeLessThan(0);
  });
});

describe('RaceSession power-ups', () => {
  function run(powerUps: boolean, seconds: number) {
    const root = document.createElement('div');
    const session: RaceSession = new RaceSession(root, fakeRender(), {
      trackId: 'coastal',
      powerUps,
      random: mulberry32(5),
      racers: [
        { id: 'me', name: 'Me', color: 0xff0000, control: 'player' },
        { id: 'b1', name: 'Bolek', color: 0x00ff00, control: 'ai' },
        { id: 'b2', name: 'Zenek', color: 0x0000ff, control: 'ai' },
        { id: 'b3', name: 'Grażyna', color: 0xffff00, control: 'ai' },
      ],
      onQuit: () => {},
      readInput: () => ({ ...autopilot(session.player!.kart, session.track), pause: false }),
    });
    const events: string[] = [];
    for (let i = 0; i < seconds / SIM_DT; i++) {
      session.step(SIM_DT);
      for (const e of session.itemEvents) events.push(`${e.type}:${'racer' in e ? e.racer : ''}`);
    }
    return { session, events, root };
  }

  it('bots pick up and use items during a race', () => {
    const { events } = run(true, 70);
    expect(events.filter((e) => e.startsWith('pickup:b')).length).toBeGreaterThan(2);
    expect(events.filter((e) => e.startsWith('use:b')).length).toBeGreaterThan(1);
  });

  it('with power-ups off there are no boxes, no events and no item slot', () => {
    const { session, events, root } = run(false, 20);
    expect(session.items.boxes).toHaveLength(0);
    expect(events).toEqual([]);
    session.frame(0);
    expect(root.querySelector<HTMLElement>('.hud-item')!.style.display).toBe('none');
  });
});

describe('RaceSession time trial', () => {
  beforeEach(() => localStorage.clear());

  function timeTrial(laps: number) {
    const root = document.createElement('div');
    const rc = fakeRender();
    const session: RaceSession = new RaceSession(root, rc, {
      trackId: 'coastal',
      timeTrial: true,
      powerUps: true, // ignored in Time Trial
      laps,
      random: mulberry32(1),
      racers: [{ id: 'me', name: 'Me', color: 0xff0000, control: 'player' }],
      onQuit: () => {},
      readInput: () => ({ ...autopilot(session.player!.kart, session.track), pause: false }),
    });
    return { session, root, rc };
  }

  function runUntilResults(session: RaceSession, maxSeconds = 400) {
    for (let i = 0; i < maxSeconds / SIM_DT && session.phase !== 'results'; i++) {
      session.step(SIM_DT);
    }
  }

  it('is solo with no item boxes, no position, and saves lap/race records with a ghost', () => {
    const { session, root } = timeTrial(2);
    expect(session.racers).toHaveLength(1);
    expect(session.items.boxes).toHaveLength(0);
    session.frame(0);
    expect(root.querySelector('.hud-pos')?.textContent).toBe('');
    runUntilResults(session);
    expect(session.phase).toBe('results');
    const rec = JSON.parse(localStorage.getItem('wk.records')!).coastal;
    const p = session.player!.progress;
    expect(rec.bestLap).toBeCloseTo(p.bestLap!, 5);
    expect(rec.bestRace).toBeCloseTo(p.finishTime!, 5);
    // Ghost covers the whole lap.
    expect(rec.ghost.poses.length / 4).toBeGreaterThanOrEqual(Math.floor(rec.bestLap * 20));
    expect(root.querySelector('.result-notes')?.textContent).toContain('Nowy rekord!');
  });

  it('replays the saved ghost during the next attempt, in sync with the lap timer', () => {
    const first = timeTrial(1);
    runUntilResults(first.session);
    first.session.dispose();

    const { session, rc } = timeTrial(1);
    const ghostRoot = () => rc.scene.children.filter((o) => o.visible && o.type === 'Group').length;
    // During the countdown the ghost is hidden.
    session.step(SIM_DT);
    session.frame(0);
    const before = ghostRoot();
    // Drive into lap 1 and check the ghost tracks a recorded pose.
    for (let i = 0; i < 9 / SIM_DT; i++) session.step(SIM_DT);
    session.frame(0);
    expect(ghostRoot()).toBe(before + 1);
    const p = session.player!.progress;
    expect(p.lap).toBe(1);
    const rec = JSON.parse(localStorage.getItem('wk.records')!).coastal;
    // The same autopilot drives the same line: the ghost is right next to us.
    const k = session.player!.kart;
    const ghost = rc.scene.children.find(
      (o) =>
        o.visible && o.type === 'Group' && Math.hypot(o.position.x - k.x, o.position.z - k.z) < 3,
    );
    expect(ghost).toBeTruthy();
    expect(rec.ghost).toBeTruthy();
  });

  it('a slower lap keeps the old record and ghost', () => {
    localStorage.setItem(
      'wk.records',
      JSON.stringify({
        coastal: { bestLap: 1, bestRace: 2, ghost: { poses: [0, 0, 0, 0], lapTime: 1 } },
      }),
    );
    const { session } = timeTrial(1);
    runUntilResults(session);
    const rec = JSON.parse(localStorage.getItem('wk.records')!).coastal;
    expect(rec).toEqual({ bestLap: 1, bestRace: 2, ghost: { poses: [0, 0, 0, 0], lapTime: 1 } });
  });
});

describe('RaceSession simSpeed', () => {
  it('runs N times more simulation per frame', () => {
    const make = () =>
      new RaceSession(document.createElement('div'), fakeRender(), {
        trackId: 'coastal',
        random: mulberry32(1),
        racers: [{ id: 'me', name: 'Me', color: 0xff0000, control: 'player' }],
        onQuit: () => {},
        readInput: () => ({ ...NO_INPUT, pause: false }),
      });
    const a = make();
    const b = make();
    b.simSpeed = 4;
    for (let i = 0; i < 10; i++) {
      a.frame(0.05);
      b.frame(0.05);
    }
    expect(b.clock).toBeCloseTo(a.clock * 4, 5);
  });
});

describe('RaceSession audio', () => {
  it('plays the countdown, GO and race sounds through the audio engine', async () => {
    const { AudioEngine } = await import('../src/audio/engine');
    const { fakeFactory } = await import('./helpers/fake-audio');
    const { factory } = fakeFactory();
    const audio = new AudioEngine(factory);
    audio.log = [];
    audio.unlock();
    await Promise.resolve();
    const session: RaceSession = new RaceSession(document.createElement('div'), fakeRender(), {
      trackId: 'coastal',
      difficulty: 'normal',
      audio,
      random: mulberry32(3),
      racers: [
        { id: 'me', name: 'Me', color: 0xff0000, control: 'player' },
        { id: 'b1', name: 'Bolek', color: 0x00ff00, control: 'ai' },
      ],
      onQuit: () => {},
      readInput: () => ({ ...autopilot(session.player!.kart, session.track), pause: false }),
    });
    for (let i = 0; i < 50 / SIM_DT; i++) {
      session.step(SIM_DT);
      if (i % 4 === 0) session.frame(0); // render (engine voices) without advancing
    }
    const log = audio.log!;
    expect(log.slice(0, 4)).toEqual(['countdown', 'countdown', 'countdown', 'go']);
    expect(log).toContain('pickup'); // the player drove through an item box
    expect(log).toContain('lap');
    expect(log.some((n) => n.startsWith('mini-turbo'))).toBe(true); // bot drifting
    session.dispose();
  });
});

describe('shader warm-up', () => {
  it('compiles every material before the race, hidden ones and mid-race items included', () => {
    const rc = fakeRender();
    const compiled = new Set<THREE.Material>();
    let calls = 0;
    (rc.renderer as unknown as { compile: (s: THREE.Scene) => void }).compile = (s) => {
      calls++;
      // Like three.js, compile only what is visible at the time.
      s.traverseVisible((o) => {
        const m = (o as THREE.Mesh).material;
        if (m) for (const x of Array.isArray(m) ? m : [m]) compiled.add(x);
      });
    };
    const hiddenBefore: THREE.Object3D[] = [];
    const session = new RaceSession(document.createElement('div'), rc, {
      trackId: 'coastal',
      random: mulberry32(1),
      racers: [
        { id: 'me', name: 'Me', color: 0xff0000, control: 'player' },
        { id: 'b1', name: 'Bolek', color: 0x00ff00, control: 'ai' },
      ],
      onQuit: () => {},
      readInput: () => ({ ...NO_INPUT, pause: false }),
    });
    // Once as they are, once with the karts see-through (ghosts).
    expect(calls).toBe(2);
    rc.scene.traverse((o) => {
      if (!o.visible) hiddenBefore.push(o);
    });
    // Hidden things (boost flames, sparks) were compiled, and are hidden again.
    expect(hiddenBefore.length).toBeGreaterThan(0);
    for (const o of hiddenBefore) {
      const m = (o as THREE.Mesh).material;
      if (m && !Array.isArray(m)) expect(compiled.has(m)).toBe(true);
    }
    // Every material in the scene now was compiled, plus the slick's and the puck's, which
    // only appear mid-race (and the samples were taken out again).
    rc.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m && !Array.isArray(m)) expect(compiled.has(m)).toBe(true);
    });
    const sceneMats = new Set<THREE.Material>();
    rc.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m && !Array.isArray(m)) sceneMats.add(m);
    });
    expect([...compiled].filter((m) => !sceneMats.has(m)).length).toBeGreaterThanOrEqual(2);
    session.dispose();
  });
});

describe('RaceSession on a phone', () => {
  const portrait = { matches: false };
  let session: RaceSession;
  let root: HTMLElement;
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 10; i++) session.frame(0.1);
  };
  const start = (timeTrial = false) => {
    portrait.matches = false;
    vi.stubGlobal('matchMedia', () => portrait);
    root = document.createElement('div');
    session = new RaceSession(root, fakeRender(), {
      trackId: 'coastal',
      random: mulberry32(1),
      timeTrial,
      touch: true,
      racers: [
        { id: 'me', name: 'Me', color: 0xff0000, control: 'player' },
        { id: 'b1', name: 'Bolek', color: 0x00ff00, control: 'ai' },
      ],
      onQuit: () => {},
    });
  };
  afterEach(() => {
    session.dispose();
    vi.unstubAllGlobals();
  });

  it('drives off by itself after the countdown', () => {
    start();
    const { x, z } = session.player!.kart;
    run(6);
    const k = session.player!.kart;
    expect(Math.hypot(k.x - x, k.z - z)).toBeGreaterThan(10);
  });

  it('the countdown waits for the phone to be turned; turned mid-race, the race is paused', () => {
    start();
    portrait.matches = true;
    run(5);
    expect(session.clock).toBe(0);
    expect(session.paused).toBe(false);
    portrait.matches = false;
    run(5);
    expect(session.phase).toBe('racing');
    portrait.matches = true;
    run(0.1);
    expect(session.paused).toBe(true);
    portrait.matches = false;
    run(0.1);
    expect(session.paused).toBe(true); // until the player is ready
    expect(root.querySelector('.screen.pause')).not.toBeNull();
  });

  it('pauses when the page goes out of sight', () => {
    start();
    run(5);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    hidden.mockRestore();
    expect(session.paused).toBe(true);
  });

  it('shows the power-up on its button, and no button where there are none', () => {
    start();
    run(0.1);
    expect(root.querySelector('.touch-item .hud-item')).not.toBeNull();
    session.dispose();
    start(true);
    run(0.1);
    expect(root.querySelector('.touch-controls.no-items')).not.toBeNull();
  });
});
