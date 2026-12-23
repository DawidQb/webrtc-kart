import type { TrackDef } from './types';
import { MAP, PLACES } from './zywiec-real/data';

/**
 * Żywiec as it is: one long lap of the real town at true scale, on a summer afternoon.
 *
 * Rynek → Komorowskich → the Rybarski roundabout → Kopernika → Most Sporyski over the
 * Koszarawa → Sporysz (Sporyska, Podgórska, Wspólna) → up and over the foot of Grojec → the
 * amphitheatre → the footbridge → the castle park with its lime avenue (Aleja Lipowa) and the
 * Chinese House → through the gate of the castle → Kościuszki → back on the Rynek.
 *
 * The centre line follows the real streets (see scripts/real-map); x is east, z is south.
 */
export const zywiecReal: TrackDef = {
  id: 'zywiec-real',
  points: MAP.lap,
  // Real streets are narrow: as narrow as four karts can race on.
  halfWidth: 5.5,
  shoulder: 2.2,
  laps: 1,
  credits:
    'Map: © OpenStreetMap contributors, Overture Maps (ODbL) · Terrain Tiles · Copernicus Sentinel-2 2026',
  ramps: [],
  paved: [
    [0, PLACES.komorowskich],
    [PLACES.kosciuszki, 1],
  ],
  boostPads: [
    { at: 0.105, offset: 0 }, // Komorowskich
    { at: 0.175, offset: -1.5 },
    { at: 0.285, offset: 1.5 }, // Kopernika
    { at: 0.352, offset: 0 }, // onto Most Sporyski
    { at: 0.4, offset: 0 }, // Sporyska
    { at: 0.556, offset: 0 }, // the climb up Grojec
    { at: 0.735, offset: 0 }, // onto the footbridge
    { at: 0.825, offset: 0 }, // Aleja Lipowa
    { at: 0.86, offset: 0 },
  ],
  itemRows: [
    { at: 0.05, count: 4 }, // Komorowskich
    { at: 0.14, count: 4 },
    { at: 0.225, count: 4 }, // before the roundabout
    { at: 0.31, count: 4 }, // Kopernika
    { at: 0.385, count: 4 }, // Sporysz
    { at: 0.47, count: 4 },
    { at: 0.6, count: 4 }, // Grojec
    { at: 0.7, count: 4 }, // the amphitheatre
    { at: 0.8, count: 4 }, // the park
    { at: 0.89, count: 4 }, // the pond
    { at: 0.945, count: 4 }, // the castle garden
  ],
  theme: {
    sky: 0xc9dbe6,
    skyTop: 0x4f86c2,
    fog: 0xbfd0db,
    fogNear: 260,
    fogFar: 4200,
    ground: 0x6f8a45,
    road: 0x5b5c5e,
    roadLine: 0xf2f2ee,
    offroad: 0xa7a199,
    curbA: 0xb5232b,
    curbB: 0xf1efe8,
    barrierA: 0xb9bdc0,
    barrierB: 0x8d9296,
    night: false,
    // About five on a clear August afternoon: the sun in the south-west.
    light: { sun: 0xffe6c0, intensity: 2.9, sky: 0xcfe2f7, ground: 0x6d6a50, dir: [-66, 60, 48] },
    view: { near: 0.25, far: 5200 },
  },
  seed: 1268,
};
