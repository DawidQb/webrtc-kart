import { MAP, PLACES } from './kielce-real/data';
import type { TrackDef } from './types';

/**
 * Kielce as it is: one long lap of the real city at true scale, on a summer afternoon.
 *
 * Rynek → Duża → all of Sienkiewicza, past Plac Artystów and over the Silnica → the railway
 * station → round the bus station → Czarnowska → IX Wieków Kielc → Warszawska, past Galeria
 * Korona and the university of technology → Szydłówek → Orzeszkowej on Słoneczne Wzgórze →
 * al. Solidarności, past Galeria Echo → Bodzentyńska → back on the Rynek.
 *
 * The centre line follows the real streets (see scripts/real-map); x is east, z is south.
 */
export const kielceReal: TrackDef = {
  id: 'kielce-real',
  points: MAP.lap,
  halfWidth: 5.5,
  shoulder: 2.2,
  laps: 1,
  credits:
    'Map: © OpenStreetMap contributors, Overture Maps (ODbL) · Terrain Tiles · Copernicus Sentinel-2 2026',
  ramps: [],
  paved: [
    [0, PLACES.stationSquare],
    [PLACES.bodzentynska, 1],
  ],
  boostPads: [
    { at: 0.048, offset: 0 }, // Sienkiewicza
    { at: 0.108, offset: -1.5 },
    { at: 0.158, offset: 0 }, // Żelazna
    { at: 0.262, offset: 1.5 }, // IX Wieków Kielc
    { at: 0.335, offset: 0 }, // Galeria Korona
    { at: 0.405, offset: -1.5 }, // the university
    { at: 0.49, offset: 0 }, // Warszawska
    { at: 0.548, offset: 0 }, // Szydłówek
    { at: 0.592, offset: 0 }, // Orzeszkowej
    { at: 0.72, offset: 1.5 }, // al. Solidarności
    { at: 0.79, offset: 0 }, // Galeria Echo
    { at: 0.87, offset: 0 },
    { at: 0.973, offset: 0 }, // Bodzentyńska
  ],
  itemRows: [
    { at: 0.04, count: 4 }, // Sienkiewicza
    { at: 0.09, count: 4 }, // over the Silnica
    { at: 0.13, count: 4 },
    { at: 0.19, count: 4 }, // round the bus station
    { at: 0.225, count: 4 },
    { at: 0.29, count: 4 }, // IX Wieków Kielc
    { at: 0.36, count: 4 }, // Warszawska
    { at: 0.44, count: 4 },
    { at: 0.515, count: 4 },
    { at: 0.565, count: 4 }, // Szydłówek
    { at: 0.61, count: 4 }, // Orzeszkowej
    { at: 0.65, count: 4 },
    { at: 0.75, count: 4 }, // al. Solidarności
    { at: 0.83, count: 4 },
    { at: 0.905, count: 4 },
    { at: 0.965, count: 4 }, // Bodzentyńska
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
  seed: 1761,
};
