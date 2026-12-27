import type { Barrier, Section, Sign, Town } from '../real-town/spec';
import { MAP, PLACES } from './data';
import { buildLandmarks, LETTERS } from './landmarks';

const P = PLACES;

const section = (
  name: string,
  from: number,
  to: number,
  surface: Section['surface'],
  side: Section['side'],
  edge: Barrier | [left: Barrier, right: Barrier],
  lines = false,
): Section => {
  const [left, right] = Array.isArray(edge) ? edge : [edge, edge];
  return { name, from, to, surface, side, left, right, lines };
};

/** Where Sonnenallee has its green middle, on the left of the race. */
const ALLEE: [number, number] = [P.sonnenallee + 0.004, P.hertzberg - 0.004];

/** The lap, section by section (fractions of the lap, in driving order). */
const SECTIONS: Section[] = [
  section('hermannplatz', 0, P.weser, 'asphalt', 'pavement', 'crowd', true),
  section('weserstrasse', P.weser, P.reuterstr, 'setts', 'pavement', 'railing'),
  section('reuterstrasse', P.reuterstr, P.kreuzung - 0.004, 'setts', 'pavement', 'railing'),
  section('kreuzung', P.kreuzung - 0.004, ALLEE[0], 'asphalt', 'pavement', 'crowd'),
  section('sonnenallee', ...ALLEE, 'asphalt', ['verge', 'pavement'], ['railing', 'railing'], true),
  section('hertzbergstrasse', ALLEE[1], P.richardplatz, 'asphaltOld', 'pavement', 'railing'),
  section('richardplatz', P.richardplatz, P.kmPlatz, 'setts', 'pavement', 'crowd'),
  section('karlMarxPlatz', P.kmPlatz, P.kms, 'setts', 'pavement', 'railing'),
  section('karlMarxStrasse', P.kms, P.altePost, 'asphalt', 'pavement', 'railing', true),
  section('rathaus', P.altePost, P.flughafen, 'asphalt', 'pavement', 'crowd', true),
  section('flughafenstrasse', P.flughafen, P.hermannstr, 'asphalt', 'pavement', 'railing', true),
  section('hermannstrasse', P.hermannstr, P.herrfurth, 'asphalt', 'pavement', 'railing', true),
  section('herrfurthstrasse', P.herrfurth, P.platzFrom, 'setts', 'pavement', 'railing'),
  section('herrfurthplatz', P.platzFrom, P.platzTo, 'setts', 'pavement', 'crowd'),
  section('schillerkiez', P.platzTo, P.feldFrom, 'setts', 'pavement', 'railing'),
  section('feld', P.feldFrom, P.runway, 'asphaltOld', 'verge', 'guardrail'),
  section('startbahn', P.runway, P.runwayTo, 'asphaltOld', 'verge', 'guardrail'),
  section('rollbahn', P.runwayTo, P.feldTo, 'asphaltOld', 'verge', 'guardrail'),
  section('columbiadamm', P.feldTo, P.parkFrom, 'asphalt', 'pavement', 'railing', true),
  section('hasenheidePark', P.parkFrom, P.parkTo, 'alley', 'verge', 'rail'),
  section('hasenheide', P.parkTo, 1, 'asphalt', 'pavement', 'railing', true),
];

const YELLOW = '#f2c515';
const BLUE = '#1d4f9c';
const WHITE = '#ffffff';
const INK = '#17191b';
/** Berlin's street signs: black on white. */
const street = (at: number, side: 1 | -1, text: string): Sign => ({
  at,
  side,
  w: 2.6,
  h: 0.5,
  y: 2.5,
  bg: WHITE,
  fg: INK,
  text: [text],
});
/** Direction boards: black on yellow, as on Germany's main roads. */
const board = (at: number, side: 1 | -1, text: string[], w = 3.4): Sign => ({
  at,
  side,
  w,
  h: 0.6 * text.length + 0.15,
  y: 2.3,
  bg: YELLOW,
  fg: INK,
  text,
});
/** The underground's blue U. */
const metro = (at: number, side: 1 | -1): Sign => ({
  at,
  side,
  w: 1,
  h: 1,
  y: 2.9,
  bg: BLUE,
  fg: WHITE,
  text: ['U'],
});

const SIGNS: Sign[] = [
  street(0.0045, -1, 'Hermannplatz'),
  metro(0.0085, 1),
  street(P.weser + 0.0015, -1, 'Weserstraße'),
  street(P.reuterplatz - 0.002, 1, 'Reuterplatz'),
  street(P.reuterstr + 0.002, -1, 'Reuterstraße'),
  board(P.kreuzung - 0.0065, -1, ['← Sonnenallee', 'Karl-Marx-Str. ↑']),
  street(P.kreuzung - 0.0032, 1, 'Reuterstraße'),
  street(P.kreuzung + 0.0062, -1, 'Sonnenallee'),
  street(P.pannier + 0.002, -1, 'Pannierstraße'),
  street(P.fulda, -1, 'Fuldastraße'),
  street(P.erk - 0.003, -1, 'Erkstraße'),
  street(P.innstr, -1, 'Innstraße'),
  board(P.hertzberg - 0.013, -1, ['Richardplatz →', 'Baumschulenweg ↑'], 3.8),
  street(P.hertzberg + 0.004, -1, 'Hertzbergstraße'),
  board(P.richardplatz + 0.0012, -1, ['Böhmisches Dorf', 'Rixdorf 1737'], 3.6),
  street(P.schmiede - 0.004, 1, 'Richardplatz'),
  street(P.kmPlatz + 0.003, -1, 'Karl-Marx-Platz'),
  street(P.kms + 0.004, 1, 'Karl-Marx-Straße'),
  metro(P.werbellin - 0.045, 1),
  street(P.werbellin - 0.003, 1, 'Werbellinstraße'),
  metro(P.rathaus - 0.005, -1),
  board(P.rathaus - 0.0095, 1, ['Rathaus Neukölln ↑', '← Flughafenstraße'], 4),
  street(P.flughafen + 0.004, 1, 'Flughafenstraße'),
  street(P.flughafen + 0.031, -1, 'Reuterstraße'),
  street(P.hermannstr + 0.002, -1, 'Hermannstraße'),
  metro(P.boddin + 0.002, 1),
  board(P.herrfurth - 0.008, -1, ['Tempelhofer', 'Feld →'], 3),
  street(P.herrfurth + 0.004, -1, 'Herrfurthstraße'),
  street(P.platzFrom - 0.001, -1, 'Herrfurthplatz'),
  street(P.feldFrom - 0.008, -1, 'Oderstraße'),
  board(P.feldFrom + 0.004, 1, ['Tempelhofer Feld', '↑ 27L'], 3.8),
  street(P.columbia + 0.003, -1, 'Columbiadamm'),
  board(P.parkFrom - 0.008, 1, ['← Volkspark', 'Hasenheide'], 3.4),
  street(P.hasenheide + 0.002, -1, 'Hasenheide'),
  board(P.neueWelt - 0.004, -1, ['Hermannplatz ↑', 'Neue Welt →'], 3.4),
];

const ARABIC = {
  sweets: 'حلويات',
  restaurant: 'مطعم',
  bakery: 'مخبز',
  coffee: 'قهوة',
};

/** The runway's centre line and that of the taxiway round the field (surveyed). */
const RUNWAY: [number, number][] = [
  [-1240, 1298.6],
  [-436, 1241],
];
const TAXIWAY: [number, number][] = [
  [-400, 1663],
  [-432, 1582],
  [-502, 1176],
  [-519, 1150],
  [-539, 1141],
  [-649, 1131],
  [-729, 1116],
  [-854, 1078],
  [-960, 1015],
  [-1068, 915],
  [-1133, 866],
  [-1199, 830],
  [-1260, 805],
];
const aside = (d: number): [number, number][] =>
  RUNWAY.map(([x, z]): [number, number] => [x + d * 0.0715, z + d * 0.9974]);

/** How the lap through Neukölln is dressed. */
export const NEUKOELLN: Town = {
  map: MAP,
  grid: {
    minX: -2870,
    minZ: -2440,
    size: 6120,
    step: 12,
    grow: 1.18,
    maxStep: 90,
    inner: { minX: -1290, maxX: 1690, minZ: -260, maxZ: 1560 },
  },
  paint: { x: -1290, z: -270, w: 2990, h: 1840, px: 4096 },
  sections: SECTIONS,
  bridges: {},
  crossings: [],
  zebras: [
    P.weser - 0.003,
    P.reuterstr + 0.004,
    P.kreuzung - 0.0048,
    P.kreuzung + 0.0048,
    P.pannier - 0.0015,
    P.fulda - 0.002,
    P.erk + 0.001,
    P.innstr - 0.002,
    P.hertzberg - 0.006,
    P.kms + 0.007,
    P.werbellin + 0.002,
    P.rathaus - 0.002,
    P.arcaden + 0.002,
    P.flughafen + 0.029,
    P.boddin - 0.002,
    P.herrfurth - 0.0035,
    P.feldFrom - 0.006,
    P.moschee,
    P.neueWelt + 0.004,
  ],
  green: [[P.parkFrom + 0.002, P.parkTo - 0.002]],
  grass: [
    [P.feldFrom + 0.004, P.runway - 0.003],
    [P.runwayTo + 0.008, P.feldTo - 0.002],
    [P.parkFrom + 0.004, P.parkTo - 0.004],
  ],
  trees: [
    // The old limes and chestnuts on the green of Richardplatz.
    [1496, 1383, 'lime', 96],
    [1482, 1374, 'lime', 104],
    [1438, 1404, 'lime', 92],
    [1424, 1396, 'lime', 100],
    // Clipped plane trees in rows before the town hall.
    ...[0, 1, 2, 3, 4].flatMap((i) =>
      [0, 1, 2].map((j): [number, number, 'lime', number] => [
        732 + i * 4.6 + j * 5.2,
        613 + i * 5.5 - j * 4.3,
        'lime',
        44,
      ]),
    ),
  ],
  treeless: [],
  lamps: [
    { from: 0.001, to: P.weser, step: 25, kind: 'crook' },
    { from: P.weser, to: P.kreuzung, step: 27, kind: 'lantern' },
    { from: P.kreuzung + 0.005, to: P.hertzberg, step: 36, kind: 'tall' },
    { from: P.hertzberg, to: P.richardplatz, step: 30, kind: 'tall' },
    { from: P.richardplatz, to: P.kms, step: 22, kind: 'lantern' },
    { from: P.kms, to: P.flughafen, step: 34, kind: 'crook' },
    { from: P.flughafen, to: P.herrfurth, step: 34, kind: 'tall' },
    { from: P.herrfurth, to: P.feldFrom, step: 25, kind: 'lantern' },
    { from: P.feldTo, to: P.parkFrom, step: 36, kind: 'tall' },
    { from: P.parkFrom + 0.004, to: P.parkTo, step: 32, kind: 'lantern' },
    { from: P.parkTo + 0.002, to: 1, step: 34, kind: 'crook' },
  ],
  poles: [],
  busStops: [
    [P.sonnenallee + 0.0049, -1],
    [P.fulda + 0.008, -1],
    [P.innstr + 0.014, -1],
    [P.kms + 0.021, -1],
    [P.flughafen + 0.02, -1],
    [P.boddin + 0.01, -1],
    [P.moschee + 0.012, -1],
    [P.hasenheide + 0.018, -1],
  ],
  balconies: true,
  stucco: true,
  facades: [
    { at: [335.8, 24.3], hex: 0xe9d9a6, layer: 'tenement' }, // Sonnenallee 27, by the corner
    { at: [277, 45], hex: 0xd9cdb8, layer: 'tenementArch' }, // Sonnenallee 26
    { at: [278, -15], hex: 0xe6c9a8, layer: 'stucco' }, // Sonnenallee 21a
    { at: [308, 66], hex: 0xcfd6cb, layer: 'stucco' }, // Sonnenallee 28
    { at: [1082, 560], hex: 0xb5503c, layer: 'brickWindows', shops: false }, // the police station on Erkstraße
    { at: [871, 771], hex: 0xb0523f, layer: 'brickWindows', shops: false }, // the old post office
    { at: [662, 548], hex: 0xc4ab8a, layer: 'rustic', shops: false }, // the district court
    { at: [1461, 1406], hex: 0xe8dcc4, layer: 'house', shops: false }, // the smithy of 1624
    { at: [1452.7, 1408.3], hex: 0xe3d3b4, layer: 'house', shops: false }, // its neighbours
    { at: [1471.4, 1402.5], hex: 0xd9b8a0, layer: 'tenement', shops: false },
  ],
  shops: [
    {
      on: [P.kreuzung - 0.003, P.erk + 0.03],
      names: [
        ['#1d3f35', '#ffffff', `KONDITOREI · ${ARABIC.sweets}`],
        ['#141618', '#f2c94c', `RESTAURANT · ${ARABIC.restaurant}`],
        ['#f2c515', '#17191b', `${ARABIC.sweets} · SÜSSES`],
        ['#17191b', '#ffffff', 'BARBER SHOP'],
        ['#7c1f24', '#ffffff', `BÄCKEREI · ${ARABIC.bakery}`],
        ['#16315f', '#ffffff', 'HANDY · REPARATUR'],
        ['#ffffff', '#b3262b', 'FALAFEL · SCHAWARMA'],
        ['#2b1b3a', '#f0b9e0', `SHISHA CAFÉ · ${ARABIC.coffee}`],
        ['#0f6b3c', '#ffffff', 'OBST & GEMÜSE'],
        ['#ffffff', '#1d4f9c', 'REISEBÜRO'],
        ['#c8202f', '#ffffff', 'APOTHEKE'],
        ['#20262b', '#e8dcc4', 'JUWELIER'],
      ],
    },
    {
      on: [0, 1],
      names: [
        ['#17191b', '#f2c94c', 'SPÄTI'],
        ['#e9e2d0', '#2b2f33', 'CAFÉ'],
        ['#3a4a3f', '#f0ead8', 'BUCHLADEN'],
        ['#c2492f', '#ffffff', 'DÖNER KEBAP'],
        ['#2f4d6b', '#ffffff', 'WASCHSALON'],
        ['#f0ead8', '#7c1f24', 'BLUMEN'],
        ['#23272b', '#ffffff', 'FAHRRÄDER'],
        ['#6b2f45', '#ffffff', 'FRISEUR'],
        ['#e8dcc4', '#3a2f28', 'TRÖDEL'],
        ['#1f5d63', '#ffffff', 'KIOSK · PAKETE'],
      ],
    },
  ],
  parked: [
    [P.weser + 0.004, P.kreuzung - 0.006, 0],
    [P.kreuzung + 0.007, P.hertzberg - 0.006, -1],
    [P.hertzberg + 0.004, P.richardplatz - 0.002, 0],
    [P.richardplatz + 0.008, P.kms - 0.002, 0],
    [P.kms + 0.006, P.flughafen - 0.002, 0],
    [P.flughafen + 0.004, P.hermannstr - 0.004, 0],
    [P.hermannstr + 0.003, P.platzFrom - 0.002, 0],
    [P.platzTo, P.feldFrom - 0.005, 0],
    [P.columbia + 0.004, P.parkFrom - 0.006, 0],
    [P.hasenheide + 0.003, 0.985, 0],
  ],
  strips: [{ on: ALLEE, d: [6, 12.5], colour: '#64813c' }],
  meadow: 'rgba(160,152,88,0.72)',
  drawn: [
    { line: TAXIWAY, w: 23, colour: '#8d8b85' },
    { line: RUNWAY, w: 43, colour: '#a09d95' },
    { line: RUNWAY, w: 37, colour: '#7f7e7a' },
    ...[-19.5, 19.5].map((d) => ({ line: aside(d), w: 0.9, colour: '#dedcd4' })),
    // The threshold's piano keys.
    ...Array.from({ length: 8 }, (_, i) => ({
      line: aside(-15.75 + i * 4.5).map(([, z], k): [number, number] => [k ? -470 : -500, z]),
      w: 1.8,
      colour: '#e2e0d8',
    })),
    { line: TAXIWAY, w: 0.35, colour: '#d9b43a' },
  ],
  wash: 'rgba(140,142,122,0.26)',
  patches: [
    [2, -22, 25, '#a9a49a'], // Hermannplatz, paved in granite
    [22, -58, 23, '#a9a49a'],
    [-8, 10, 18, '#a9a49a'],
    [738, 628, 20, '#b3aea3'], // the town hall's forecourt
    [1500, 1382, 15, '#8c9560'], // the green of Richardplatz
    [1458, 1392, 14, '#8c9560'],
    [-165, 1080, 40, '#8a9a58'], // Herrfurthplatz
    [-1015, 575, 24, '#c4bfb2'], // the mosque's court
  ],
  signs: SIGNS,
  letters: LETTERS,
  banners: [
    ['#f2c515', '#17191b', 'NEUKÖLLN'],
    ['#ffffff', '#c8202f', 'KART GP'],
    ['#17191b', '#f2c515', 'NEUKÖLLN 2026'],
    ['#c8202f', '#ffffff', 'HERMANNPLATZ · SONNENALLEE'],
    ['#1d4f9c', '#ffffff', 'RIXDORF · SCHILLERKIEZ'],
  ],
  trains: [],
  flow: [0.8, 0.6],
  towers: [
    {
      // The television tower on Alexanderplatz: shaft, sphere, red and white aerial.
      peak: 'fernsehturm',
      parts: [
        [0, 200, 11, 7, 0x8793a0],
        [200, 208, 7, 14, 0x6a7784],
        [208, 218, 14, 16.5, 0x748290],
        [218, 226, 16.5, 13.5, 0x8e9ba7],
        [226, 234, 13.5, 5, 0x7d8a96],
        [234, 250, 6, 6, 0x8793a0],
        ...Array.from({ length: 6 }, (_, i): [number, number, number, number, number] => [
          250 + i * 19.5,
          269.5 + i * 19.5,
          5 - i * 0.6,
          4.4 - i * 0.6,
          i % 2 ? 0xc4ccd2 : 0xa04a45,
        ]),
      ],
    },
  ],
  landmarks: buildLandmarks,
};
