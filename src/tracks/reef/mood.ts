import * as THREE from 'three';
import type { Track } from '../track';
import type { Mood } from '../track-mesh';
import { darkness, smooth, zone } from './zones';

/** The water at one place, by day. */
interface Look {
  sky: number;
  top: number;
  fog: number;
  /** How far one sees (m). */
  far: number;
  sun: number;
  light: number;
  ambient: number;
}

const REEF: Look = {
  sky: 0x2fa9c4,
  top: 0x93ecf2,
  fog: 0x2fa9c4,
  far: 175,
  sun: 0xfff6e2,
  light: 2.1,
  ambient: 1.15,
};
const LOOKS = {
  reef: REEF,
  kelp: {
    sky: 0x2b8f7c,
    top: 0x9be6b4,
    fog: 0x2b8f7c,
    far: 125,
    sun: 0xf6ffd8,
    light: 1.8,
    ambient: 1.05,
  },
  wreck: {
    sky: 0x1a7394,
    top: 0x5cc0cf,
    fog: 0x1a7394,
    far: 135,
    sun: 0xd2f4ff,
    light: 1.6,
    ambient: 1.15,
  },
  wall: {
    sky: 0x0b3f68,
    top: 0x2a86ab,
    fog: 0x0b3f68,
    far: 150,
    sun: 0xa8dcff,
    light: 0.95,
    ambient: 0.8,
  },
  trench: {
    sky: 0x010812,
    top: 0x020d1c,
    fog: 0x010812,
    far: 125,
    sun: 0x5fa8ff,
    light: 0.1,
    ambient: 0.34,
  },
  whale: {
    sky: 0x0a3558,
    top: 0x1f7ba6,
    fog: 0x0a3558,
    far: 235,
    sun: 0x9fdcff,
    light: 1.15,
    ambient: 0.8,
  },
  hole: {
    sky: 0x125f8c,
    top: 0x58c4dc,
    fog: 0x125f8c,
    far: 175,
    sun: 0xd8f6ff,
    light: 1.6,
    ambient: 1,
  },
  garden: { ...REEF, sky: 0x36b3c6, fog: 0x36b3c6, far: 165 },
} satisfies Record<string, Look>;

/** The same water by moonlight. */
const NIGHT = { sky: 0x0d2152, top: 0x4a3f96, sun: 0xb8b4ff };

/** Sky, fog and light for a camera at lap distance `s`, `night` (0..1) into the spawning. */
export function moods(t: Track): (s: number, night: number) => Mood {
  const at = (id: Parameters<typeof zone>[1], f = 0) => {
    const z = zone(t, id);
    return z.from + f * z.length;
  };
  const keys: [number, Look][] = [
    [0, LOOKS.reef],
    [at('kelp') - 40, LOOKS.reef],
    [at('kelp', 0.45), LOOKS.kelp],
    [at('wreck') - 10, LOOKS.kelp],
    [at('wreck', 0.35), LOOKS.wreck],
    [at('wall') + 5, LOOKS.wreck],
    [at('wall', 0.45), LOOKS.wall],
    [at('trench') + 5, LOOKS.trench],
    [at('whale') - 40, LOOKS.trench],
    [at('whale') + 45, LOOKS.whale],
    [at('hole') - 15, LOOKS.whale],
    [at('hole', 0.3), LOOKS.hole],
    [at('hole', 0.6), LOOKS.hole],
    [at('garden') + 10, LOOKS.garden],
    [t.length, LOOKS.reef],
  ];
  const [a, b] = [new THREE.Color(), new THREE.Color()];
  const mix = (x: number, y: number, f: number) => a.setHex(x).lerp(b.setHex(y), f).getHex();
  const cache = new Map<string, Mood>();
  return (s, night) => {
    // In steps, so that the light is only set when it has changed.
    const [i, n] = [Math.round(t.wrapS(s) / 2.5) * 2.5, Math.round(night * 40) / 40];
    const key = `${i}/${n}`;
    const known = cache.get(key);
    if (known) return known;
    let k = 0;
    while (k < keys.length - 2 && keys[k + 1][0] < i) k++;
    const [[s0, p], [s1, q]] = [keys[k], keys[k + 1]];
    const f = smooth(s0, s1, i);
    const num = (x: number, y: number) => x + (y - x) * f;
    // It cannot get any darker in the trench.
    const m = n * (1 - 0.85 * darkness(t, i));
    const mood: Mood = {
      sky: mix(mix(p.sky, q.sky, f), NIGHT.sky, m),
      skyTop: mix(mix(p.top, q.top, f), NIGHT.top, m),
      fog: mix(mix(p.fog, q.fog, f), NIGHT.sky, m),
      fogNear: 16,
      fogFar: num(p.far, q.far),
      sun: mix(mix(p.sun, q.sun, f), NIGHT.sun, m),
      sunlight: num(p.light, q.light) * (1 - 0.62 * m),
      skylight: num(p.ambient, q.ambient) * (1 - 0.36 * m),
    };
    cache.set(key, mood);
    return mood;
  };
}
