// @vitest-environment jsdom
/**
 * PRD §18.2: Race vs AI on both tracks, power-ups on and off, all 3 difficulties, finishes with
 * correct places and times.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { autopilot } from '../src/game/autopilot';
import { NO_INPUT } from '../src/game/kart-physics';
import { SIM_DT } from '../src/game/loop';
import { RaceSession } from '../src/game/session';
import type { RenderContext } from '../src/game/renderer';
import type { Difficulty } from '../src/settings';
import { getTrack } from '../src/tracks';
import { TRACK_IDS, type TrackId } from '../src/tracks/types';
import { mulberry32 } from '../src/util/rng';

const fakeRender = (): RenderContext => ({
  scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(),
  renderer: { render() {}, dispose() {} } as unknown as THREE.WebGLRenderer,
  dispose() {},
});

const TRACKS: TrackId[] = [...TRACK_IDS];
const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];

describe('release matrix: race vs AI', () => {
  for (const track of TRACKS)
    for (const powerUps of [true, false])
      for (const difficulty of DIFFICULTIES)
        it(`${track}, power-ups ${powerUps ? 'on' : 'off'}, ${difficulty}`, () => {
          // The true-scale Żywiec is raced over a single, long lap.
          const laps = getTrack(track).def.laps ?? 2;
          const s: RaceSession = new RaceSession(document.createElement('div'), fakeRender(), {
            trackId: track,
            difficulty,
            powerUps,
            laps,
            random: mulberry32(track.length * 7 + DIFFICULTIES.indexOf(difficulty)),
            racers: [
              { id: 'me', name: 'Me', color: 0xff0000, control: 'player' },
              { id: 'b1', name: 'B1', color: 0x00ff00, control: 'ai' },
              { id: 'b2', name: 'B2', color: 0x0000ff, control: 'ai' },
              { id: 'b3', name: 'B3', color: 0xffff00, control: 'ai' },
            ],
            onQuit() {},
            readInput: () => ({
              ...(s?.player ? autopilot(s.player.kart, s.track) : NO_INPUT),
              item: true,
              pause: false,
            }),
          });
          // Long laps take longer: at 18 m/s with a minute to spare.
          const limit = Math.max(200, 60 + (laps * getTrack(track).length) / 18);
          let steps = 0;
          while (s.phase !== 'results' && steps++ < limit / SIM_DT) s.step(SIM_DT);
          expect(s.phase).toBe('results');
          expect(s.items.enabled).toBe(powerUps);

          const rows = s.results();
          expect(rows).toHaveLength(4);
          const me = rows.find((r) => r.isPlayer)!;
          expect(me.time).not.toBeNull();
          // Places: finishers first, in time order; then the rest.
          const times = rows.map((r) => r.time);
          const finished = times.filter((x): x is number => x !== null);
          expect(times.slice(0, finished.length)).toEqual(finished);
          expect([...finished].sort((a, b) => a - b)).toEqual(finished);
          // Times add up for every finisher: total = sum of laps, best lap = fastest lap.
          for (const r of s.racers.filter((x) => x.progress.finished)) {
            const p = r.progress;
            expect(p.lapTimes).toHaveLength(laps);
            const sum = p.lapTimes.reduce((a, b) => a + b, 0);
            // The clock starts at GO; lap 1 starts when crossing the line from the grid.
            const runUp = p.finishTime! - sum;
            expect(runUp).toBeGreaterThanOrEqual(0);
            expect(runUp).toBeLessThan(3);
            expect(p.bestLap).toBeCloseTo(Math.min(...p.lapTimes), 6);
            expect(p.bestLap!).toBeGreaterThan(25);
          }
        }, 60_000);
});
