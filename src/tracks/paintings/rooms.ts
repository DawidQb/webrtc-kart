import type { Track } from '../track';

/**
 * The museum's rooms and the pictures between them, as closed convex spaces along the lap. They
 * touch only where the road leads through a gilded frame from one into the next: what is seen
 * through a frame is really there, and nothing else of the next room shows.
 */

export const ROOM_IDS = [
  'hall',
  'starry',
  'wave',
  'court',
  'seurat',
  'grunwald',
  'sculpture',
  'klimt',
  'scream',
  'attic',
  'leonardo',
  'mondrian',
] as const;
export type RoomId = (typeof ROOM_IDS)[number];

/** Which of the lap's control points each room begins at (its frame stands there). */
const FIRST_POINT: Record<RoomId, number> = {
  hall: 153,
  starry: 7,
  wave: 20,
  court: 35,
  seurat: 43,
  grunwald: 60,
  sculpture: 78,
  klimt: 84,
  scream: 102,
  attic: 118,
  leonardo: 125,
  mondrian: 140,
};

/** The rooms of the museum itself; the others are paintings. */
export const HALLS: readonly RoomId[] = ['hall', 'court', 'sculpture', 'attic'];
export const isHall = (id: RoomId): boolean => HALLS.includes(id);

/** The frames' opening (m): half its width, and its height above the road. */
export const GATE = { half: 8.7, height: 10.5 } as const;

/** Which other picture's sky (and guests) a picture gets at midnight. */
export const SWAP: Partial<Record<RoomId, RoomId>> = {
  starry: 'klimt',
  wave: 'starry',
  seurat: 'wave',
  grunwald: 'scream',
  klimt: 'mondrian',
  scream: 'leonardo',
  leonardo: 'grunwald',
  mondrian: 'seurat',
};

export interface Room {
  id: RoomId;
  index: number;
  /** Lap distance of the frames it begins and ends with (`to` < `from` across the start line). */
  from: number;
  to: number;
  /** Length of the lap in it (m). */
  length: number;
  /** How high its walls are. */
  height: number;
  /** The room's outline: a convex polygon (x, z). */
  outline: [number, number][];
  /** Planes of its two frames, x·a + z·b + c ≥ 0 inside. */
  gates: [[number, number, number], [number, number, number]];
}

function hull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: number[], a: number[], b: number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const q of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], q) <= 1e-6) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}

/** The part of a convex polygon on the inner side of a plane. */
function clip(poly: [number, number][], [a, b, c]: [number, number, number]): [number, number][] {
  const at = ([x, z]: [number, number]) => a * x + b * z + c;
  const out: [number, number][] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const [u, v] = [at(p), at(q)];
    if (u >= 0) out.push(p);
    if (u >= 0 !== v >= 0) {
      const f = u / (u - v);
      out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
    }
  });
  // A corner that lay on the plane would now be there twice.
  return out.filter((p, i) => {
    const q = out[(i + 1) % out.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-3;
  });
}

const cache = new WeakMap<Track, Room[]>();

/** The rooms, in the order of the lap (the hall with the start line first). */
export function roomsOf(track: Track): Room[] {
  const known = cache.get(track);
  if (known) return known;
  const { points } = track.def;
  const starts = ROOM_IDS.map((id) => {
    const [x, y, z] = points[FIRST_POINT[id]];
    return track.project(x, y, z).s;
  });
  const rooms = ROOM_IDS.map((id, index): Room => {
    const from = starts[index];
    const to = starts[(index + 1) % ROOM_IDS.length];
    const length = track.wrapS(to - from);
    const plane = (s: number, inward: 1 | -1): [number, number, number] => {
      const { x, z, yaw } = track.pointAt(s);
      const [a, b] = [Math.sin(yaw) * inward, Math.cos(yaw) * inward];
      return [a, b, -(a * x + b * z)];
    };
    const gates: Room['gates'] = [plane(from, 1), plane(to, -1)];
    const r = isHall(id) ? 15 : 45;
    const cloud: [number, number][] = [];
    for (let s = 0; s <= length; s += 6) {
      const p = track.pointAt(from + s);
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        cloud.push([p.x + Math.cos(a) * r, p.z + Math.sin(a) * r]);
      }
    }
    const outline = gates.reduce(clip, hull(cloud));
    return { id, index, from, to, length, height: isHall(id) ? 17 : 60, outline, gates };
  });
  cache.set(track, rooms);
  return rooms;
}

/** Is (x, z) inside the room (by at least `by` metres)? */
export function inside(room: Room, x: number, z: number, by = 0): boolean {
  const o = room.outline;
  for (let i = 0; i < o.length; i++) {
    const [ax, az] = o[i];
    const [bx, bz] = o[(i + 1) % o.length];
    const l = Math.hypot(bx - ax, bz - az);
    if (l > 1e-6 && ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / l < by) return false;
  }
  return true;
}

/** The room at lap distance `s`, and how far one has come in it (m). */
export function roomAt(track: Track, s: number): { room: Room; into: number } {
  const rooms = roomsOf(track);
  for (const room of rooms) {
    const into = track.wrapS(s - room.from);
    if (into < room.length) return { room, into };
  }
  return { room: rooms[0], into: 0 };
}
