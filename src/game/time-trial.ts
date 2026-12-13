import type { TrackId } from '../tracks/types';
import { lerpAngle } from './kart-physics';

export const RECORDS_KEY = 'wk.records';
/** Ghost sample rate (Hz). */
export const GHOST_HZ = 20;
const MAX_SAMPLES = GHOST_HZ * 180;

/** A recorded lap: poses sampled every 1/GHOST_HZ s from the lap start. */
export interface Ghost {
  /** Flat [x, y, z, yaw, x, y, z, yaw, ...], rounded to centimetres / milliradians. */
  poses: number[];
  lapTime: number;
}

export interface TrackRecord {
  bestLap: number | null;
  bestRace: number | null;
  ghost: Ghost | null;
}

export type Records = Partial<Record<TrackId, TrackRecord>>;

const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);

function sanitizeGhost(g: unknown): Ghost | null {
  if (!g || typeof g !== 'object') return null;
  const { poses, lapTime } = g as { poses?: unknown; lapTime?: unknown };
  if (!Array.isArray(poses) || poses.length % 4 !== 0 || poses.length > MAX_SAMPLES * 4)
    return null;
  if (!poses.every((p) => typeof p === 'number' && isFinite(p))) return null;
  const lt = num(lapTime);
  return lt ? { poses: poses as number[], lapTime: lt } : null;
}

export function sanitizeRecords(raw: unknown): Records {
  const out: Records = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of ['coastal', 'neon'] as const) {
    const r = (raw as Record<string, unknown>)[id];
    if (!r || typeof r !== 'object') continue;
    const rec = r as Record<string, unknown>;
    out[id] = {
      bestLap: num(rec.bestLap),
      bestRace: num(rec.bestRace),
      ghost: sanitizeGhost(rec.ghost),
    };
  }
  return out;
}

export function loadRecords(): Records {
  try {
    const raw = globalThis.localStorage?.getItem(RECORDS_KEY);
    return sanitizeRecords(raw ? JSON.parse(raw) : {});
  } catch {
    return {};
  }
}

export function saveRecords(r: Records): void {
  try {
    globalThis.localStorage?.setItem(RECORDS_KEY, JSON.stringify(r));
  } catch {
    /* storage full or unavailable: records are a nice-to-have */
  }
}

export function recordFor(id: TrackId, records = loadRecords()): TrackRecord {
  return records[id] ?? { bestLap: null, bestRace: null, ghost: null };
}

/** Records poses for the current lap. */
export class GhostRecorder {
  private poses: number[] = [];
  private next = 0;

  /** Start recording a new lap. */
  start(): void {
    this.poses = [];
    this.next = 0;
  }

  /** Sample if due. `lapT` is seconds since the lap started. */
  sample(lapT: number, x: number, y: number, z: number, yaw: number): void {
    // Loop so a gap (e.g. after a lap crossing was undone) keeps samples in sync with time.
    while (lapT + 1e-9 >= this.next && this.poses.length < MAX_SAMPLES * 4) {
      this.poses.push(round(x, 100), round(y, 100), round(z, 100), round(yaw, 1000));
      this.next += 1 / GHOST_HZ;
    }
  }

  finish(lapTime: number): Ghost {
    return { poses: this.poses, lapTime };
  }
}

const round = (v: number, f: number) => Math.round(v * f) / f;

/** Pose of a ghost `t` seconds into its lap (null when outside the recording). */
export function ghostPose(
  g: Ghost,
  t: number,
): { x: number; y: number; z: number; yaw: number } | null {
  const n = g.poses.length / 4;
  if (n === 0 || t < 0) return null;
  const f = t * GHOST_HZ;
  const i = Math.floor(f);
  if (i >= n - 1) return null;
  const a = f - i;
  const p = g.poses;
  const o = i * 4;
  return {
    x: p[o] + (p[o + 4] - p[o]) * a,
    y: p[o + 1] + (p[o + 5] - p[o + 1]) * a,
    z: p[o + 2] + (p[o + 6] - p[o + 2]) * a,
    yaw: lerpAngle(p[o + 3], p[o + 7], a),
  };
}

/** Merge a finished lap / race into the records. Returns what improved. */
export function submitResult(
  records: Records,
  id: TrackId,
  result: { lap?: { time: number; ghost: Ghost }; race?: number },
): { newLap: boolean; newRace: boolean } {
  const rec = recordFor(id, records);
  let newLap = false;
  let newRace = false;
  if (result.lap && (rec.bestLap === null || result.lap.time < rec.bestLap)) {
    rec.bestLap = result.lap.time;
    rec.ghost = result.lap.ghost;
    newLap = true;
  }
  if (result.race !== undefined && (rec.bestRace === null || result.race < rec.bestRace)) {
    rec.bestRace = result.race;
    newRace = true;
  }
  records[id] = rec;
  return { newLap, newRace };
}
