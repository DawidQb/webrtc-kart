import { describe, expect, it } from 'vitest';
import { ordinal } from '../src/i18n/format';
import {
  createProgress,
  formatTime,
  isWrongWay,
  standings,
  updateProgress,
  type ProgressEvent,
} from '../src/game/race';
import { getTrack } from '../src/tracks';

const track = getTrack('coastal');
const L = track.length;

/** Drive a racer's `s` forward from `from` to `to` (metres, may exceed L) in 1 m steps. */
function drive(p: ReturnType<typeof createProgress>, from: number, to: number, t0 = 0, speed = 20) {
  const events: ProgressEvent[] = [];
  const dir = Math.sign(to - from);
  for (let x = from; dir > 0 ? x <= to : x >= to; x += dir) {
    events.push(...updateProgress(p, track, track.wrapS(x), t0 + Math.abs(x - from) / speed));
  }
  return events;
}

describe('race progress', () => {
  it('starts on the grid with negative distance', () => {
    const p = createProgress();
    updateProgress(p, track, L - 10, 0);
    expect(p.lap).toBe(0);
    expect(p.distance).toBeCloseTo(-10);
  });

  it('crossing the line starts lap 1 without counting a lap', () => {
    const p = createProgress();
    const ev = drive(p, L - 10, L + 5);
    expect(p.lap).toBe(1);
    expect(ev).toEqual([]);
    expect(p.distance).toBeCloseTo(5);
  });

  it('counts laps, flags the final lap and finishes after 3 laps', () => {
    const p = createProgress();
    // Grid at L-10: line at L starts lap 1; laps complete at 2L, 3L and 4L.
    const ev = drive(p, L - 10, 4 * L + 2, 0, 20);
    const laps = ev.filter((e) => e.type === 'lap');
    expect(laps.map((e) => (e as { lap: number }).lap)).toEqual([1, 2, 3]);
    expect(ev.filter((e) => e.type === 'final-lap')).toHaveLength(1);
    expect(ev.at(-1)?.type).toBe('finish');
    expect(p.finished).toBe(true);
    expect(p.lapTimes).toHaveLength(3);
    for (const lt of p.lapTimes) expect(lt).toBeCloseTo(L / 20, 0);
    expect(p.bestLap).toBeCloseTo(Math.min(...p.lapTimes));
    expect(p.finishTime).toBeCloseTo((3 * L + 10) / 20, 0);
  });

  it('a shortcut that skips a checkpoint section does not count', () => {
    const p = createProgress();
    drive(p, L - 10, L + 5);
    const cpLen = L / 16;
    // Jump from section 0 straight to section 2.
    updateProgress(p, track, cpLen * 2.5, 1);
    expect(p.cp).toBe(0);
    // ...and teleporting to just before the line does not complete a lap.
    updateProgress(p, track, L - 1, 2);
    updateProgress(p, track, 1, 3);
    expect(p.lap).toBe(1);
    expect(p.lapTimes).toHaveLength(0);
  });

  it('reversing across the line undoes the lap start', () => {
    const p = createProgress();
    drive(p, L - 10, L + 5);
    drive(p, L + 5, L - 10);
    expect(p.lap).toBe(0);
    expect(p.distance).toBeCloseTo(-10);
    const ev = drive(p, L - 10, L + 5);
    expect(p.lap).toBe(1);
    expect(ev).toEqual([]);
  });

  it('reversing back over the line after a lap does not count a bogus short lap', () => {
    const p = createProgress();
    drive(p, L - 10, 2 * L + 5, 0, 20); // lap 1 done (~L/20 s), now in lap 2
    const lap1 = p.lapTimes[0];
    const t = (L + 15) / 20;
    drive(p, 2 * L + 5, 2 * L - 10, t); // back over the line
    expect(p.lap).toBe(1);
    expect(p.lapTimes).toEqual([]);
    expect(p.bestLap).toBeNull();
    const ev = drive(p, 2 * L - 10, 2 * L + 5, t + 1); // and forward again
    expect(p.lap).toBe(2);
    const laps = ev.filter((e) => e.type === 'lap') as { time: number }[];
    expect(laps).toHaveLength(1);
    expect(laps[0].time).toBeGreaterThan(lap1); // includes the time spent reversing
    expect(p.lapTimes).toHaveLength(1);
    expect(p.bestLap).toBe(p.lapTimes[0]);
  });

  it('distance is continuous and increasing through the line', () => {
    const p = createProgress();
    let prev = -Infinity;
    for (let x = L - 30; x < 2 * L + 30; x += 1) {
      updateProgress(p, track, track.wrapS(x), x);
      expect(p.distance).toBeGreaterThan(prev);
      prev = p.distance;
    }
  });
});

describe('standings', () => {
  it('finished racers first by time, then by distance', () => {
    const order = standings([
      { id: 'a', distance: 100, finishTime: null },
      { id: 'b', distance: 3000, finishTime: 50 },
      { id: 'c', distance: 200, finishTime: null },
      { id: 'd', distance: 2900, finishTime: 48 },
    ]);
    expect(order.map((o) => o.id)).toEqual(['d', 'b', 'c', 'a']);
  });
});

describe('formatting', () => {
  it('formats race times', () => {
    expect(formatTime(0)).toBe('0:00.000');
    expect(formatTime(61.2345)).toBe('1:01.235');
    expect(formatTime(null)).toBe('—');
  });

  it('formats ordinals per language', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map((n) => ordinal(n, 'en'))).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
    ]);
    expect(ordinal(1, 'pl')).toBe('1.');
    expect(ordinal(2, 'eo')).toBe('2-a');
    expect(ordinal(3, 'io')).toBe('3ma');
    expect(ordinal(4, 'sw')).toBe('wa 4');
  });
});

describe('wrong way', () => {
  it('detects driving against the track direction', () => {
    expect(isWrongWay(0, 0, 1, 10)).toBe(false);
    expect(isWrongWay(Math.PI, 0, 1, 10)).toBe(true);
    expect(isWrongWay(Math.PI, 0, 1, 1)).toBe(false); // too slow to matter
  });
});
