// @vitest-environment jsdom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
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
