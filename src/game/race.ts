import { CHECKPOINT_COUNT, type Track } from '../tracks/track';

export const LAPS = 3;
export const COUNTDOWN = 3;

/** Lap/checkpoint bookkeeping for one racer. */
export interface Progress {
  /** 0 = on the grid (before the line); 1..LAPS racing; LAPS + 1 = finished. */
  lap: number;
  /** Last checkpoint section the racer legitimately reached. */
  cp: number;
  finished: boolean;
  finishTime: number | null;
  lapStart: number;
  lapTimes: number[];
  bestLap: number | null;
  /** Continuous race distance (metres), used for positions. */
  distance: number;
  /** Seconds spent driving the wrong way. */
  wrongWay: number;
}

export type ProgressEvent =
  | { type: 'lap'; lap: number; time: number }
  | { type: 'final-lap' }
  | { type: 'finish'; time: number };

export function createProgress(): Progress {
  return {
    lap: 0,
    cp: CHECKPOINT_COUNT - 1,
    finished: false,
    finishTime: null,
    lapStart: 0,
    lapTimes: [],
    bestLap: null,
    distance: 0,
    wrongWay: 0,
  };
}

/**
 * Update progress from the racer's lap position `s`. `time` is the race clock.
 * Checkpoints must be passed in order: skipping a section does not count.
 */
export function updateProgress(
  p: Progress,
  track: Track,
  s: number,
  time: number,
  laps = LAPS,
): ProgressEvent[] {
  const events: ProgressEvent[] = [];
  const n = CHECKPOINT_COUNT;
  const cp = track.checkpointAt(s);
  if (!p.finished) {
    if (cp === (p.cp + 1) % n) {
      if (cp === 0) {
        p.lap += 1;
        if (p.lap > 1) {
          const lapTime = time - p.lapStart;
          p.lapTimes.push(lapTime);
          p.bestLap = p.bestLap === null ? lapTime : Math.min(p.bestLap, lapTime);
          events.push({ type: 'lap', lap: p.lap - 1, time: lapTime });
        }
        p.lapStart = time;
        if (p.lap > laps) {
          p.finished = true;
          p.finishTime = time;
          events.push({ type: 'finish', time });
        } else if (p.lap === laps && laps > 1) {
          events.push({ type: 'final-lap' });
        }
      }
      p.cp = cp;
    } else if (cp === (p.cp - 1 + n) % n) {
      // Driving backwards: step back, and undo a line crossing (including the lap time it
      // recorded, or re-crossing would count a bogus short lap).
      if (p.cp === 0) {
        if (p.lap > 1) {
          const undone = p.lapTimes.pop() ?? 0;
          p.lapStart -= undone;
          p.bestLap = p.lapTimes.length ? Math.min(...p.lapTimes) : null;
        }
        p.lap -= 1;
      }
      p.cp = cp;
    }
  }
  p.distance = raceDistance(p, track, s, laps);
  return events;
}

/**
 * A kart was put somewhere else on the lap (from `from` to `to`, a short way off): count the
 * checkpoints and the line in between as if it had driven there.
 */
export function carryProgress(
  p: Progress,
  track: Track,
  from: number,
  to: number,
  time: number,
  laps = LAPS,
): ProgressEvent[] {
  const events: ProgressEvent[] = [];
  const way = track.deltaS(to, from);
  const steps = Math.max(1, Math.ceil(Math.abs(way) / 5));
  for (let i = 1; i <= steps; i++) {
    const s = (from + (way * i) / steps + track.length) % track.length;
    events.push(...updateProgress(p, track, s, time, laps));
  }
  return events;
}

/**
 * Continuous race distance: laps since the line plus position in the lap. Near the line, `s`
 * may disagree with the checkpoint state; trust the checkpoint for which side we're on.
 * (Online, a remote racer's lap/checkpoint come from its owner and `s` from its position.)
 */
export function raceDistance(p: Progress, track: Track, s: number, laps = LAPS): number {
  const n = CHECKPOINT_COUNT;
  let inLap = s;
  if (p.cp === n - 1 && s < track.length / 2) inLap = s + track.length;
  if (p.cp === 0 && s > track.length / 2) inLap = s - track.length;
  return (Math.min(p.lap, laps + 1) - 1) * track.length + inLap;
}

export interface Standing {
  id: string;
  distance: number;
  finishTime: number | null;
}

/** Order racers: finished ones by finish time, then everyone else by distance. */
export function standings<T extends Standing>(racers: readonly T[]): T[] {
  return [...racers].sort((a, b) => {
    if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
    if (a.finishTime !== null) return -1;
    if (b.finishTime !== null) return 1;
    return b.distance - a.distance;
  });
}

/** Format seconds as m:ss.mmm */
export function formatTime(t: number | null): string {
  if (t === null || !isFinite(t)) return '—';
  const ms = Math.round(t * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

/** Is the kart heading against the track direction? */
export function isWrongWay(yaw: number, tx: number, tz: number, speed: number): boolean {
  const dot = Math.sin(yaw) * tx + Math.cos(yaw) * tz;
  return speed > 3 && dot < -0.3;
}
