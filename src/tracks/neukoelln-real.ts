import { MAP, PLACES } from './neukoelln-real/data';
import type { TrackDef } from './types';

/**
 * Berlin-Neukölln as it is: one long lap of the real district at true scale, on a summer
 * afternoon.
 *
 * Hermannplatz → Weserstraße → Reuterplatz → Reuterstraße → left at the crossing into
 * Sonnenallee → Hertzbergplatz → Richardplatz in old Rixdorf → Karl-Marx-Straße, past the
 * town hall and the Arcaden → Flughafenstraße → Hermannstraße → round the church on
 * Herrfurthplatz → the north runway of Tempelhofer Feld → Columbiadamm, past the mosque →
 * through the Hasenheide park → back on Hermannplatz.
 *
 * The centre line follows the real streets (see scripts/real-map); x is east, z is south.
 */
export const neukoellnReal: TrackDef = {
  id: 'neukoelln-real',
  points: MAP.lap,
  halfWidth: 5.5,
  shoulder: 2.2,
  laps: 1,
  credits:
    'Map: © OpenStreetMap contributors, Overture Maps (ODbL) · Terrain Tiles · Copernicus Sentinel-2 2026',
  ramps: [],
  paved: [
    [0, PLACES.runwayTo],
    [PLACES.hasenheide, 1],
  ],
  boostPads: [
    { at: 0.034, offset: 0 }, // Weserstraße
    { at: 0.1, offset: 0 }, // Sonnenallee
    { at: 0.15, offset: -1.5 },
    { at: 0.222, offset: 1.5 },
    { at: 0.268, offset: 0 }, // Hertzbergstraße
    { at: 0.375, offset: 0 }, // Karl-Marx-Straße
    { at: 0.436, offset: -1.5 }, // the town hall
    { at: 0.49, offset: 0 }, // Flughafenstraße, uphill
    { at: 0.55, offset: 0 }, // Hermannstraße
    { at: 0.652, offset: 2 }, // the runway
    { at: 0.665, offset: -2 },
    { at: 0.735, offset: 0 }, // the taxiway
    { at: 0.81, offset: 0 }, // Columbiadamm
    { at: 0.875, offset: 0 }, // Hasenheide
    { at: 0.948, offset: 0 },
  ],
  itemRows: [
    { at: 0.042, count: 4 }, // Weserstraße
    { at: 0.085, count: 4 }, // Sonnenallee
    { at: 0.127, count: 4 },
    { at: 0.18, count: 4 },
    { at: 0.235, count: 4 },
    { at: 0.277, count: 4 }, // Hertzbergstraße
    { at: 0.322, count: 4 }, // Richardplatz
    { at: 0.36, count: 4 }, // Karl-Marx-Straße
    { at: 0.402, count: 4 },
    { at: 0.448, count: 4 },
    { at: 0.51, count: 4 }, // Flughafenstraße
    { at: 0.577, count: 4 }, // Herrfurthstraße
    { at: 0.615, count: 4 },
    { at: 0.66, count: 5 }, // the runway
    { at: 0.71, count: 4 },
    { at: 0.76, count: 4 },
    { at: 0.823, count: 4 }, // Columbiadamm
    { at: 0.89, count: 4 }, // Hasenheide
    { at: 0.96, count: 4 },
  ],
  theme: {
    sky: 0xc6d8e6,
    skyTop: 0x4a82c4,
    fog: 0xbccddb,
    fogNear: 320,
    fogFar: 5200,
    ground: 0x7a8a4c,
    road: 0x5b5c5e,
    roadLine: 0xf2f2ee,
    offroad: 0xa39d95,
    curbA: 0xf2c515,
    curbB: 0x23272b,
    barrierA: 0xb9bdc0,
    barrierB: 0x8d9296,
    night: false,
    // About five on a clear August afternoon: the sun in the south-west.
    light: { sun: 0xffe6c0, intensity: 2.9, sky: 0xcfe2f7, ground: 0x6d6a58, dir: [-66, 60, 48] },
    view: { near: 0.25, far: 5200 },
  },
  seed: 1360,
};
