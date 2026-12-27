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

/** The lap, section by section (fractions of the lap, in driving order). */
const SECTIONS: Section[] = [
  section('rynek', 0, P.sienkiewicza, 'setts', 'pavement', 'crowd'),
  section('sienkiewicza', P.sienkiewicza, P.bridgeFrom, 'setts', 'pavement', 'crowd'),
  section('silnica', P.bridgeFrom, P.bridgeTo, 'setts', 'deck', 'bridge'),
  section('deptak', P.bridgeTo, P.stationSquare, 'setts', 'pavement', 'crowd'),
  section('zelazna', P.stationSquare, P.busFrom, 'asphalt', 'pavement', 'railing', true),
  section('dworzec', P.busFrom, P.busTo, 'asphalt', 'pavement', ['guardrail', 'railing']),
  section('czarnowska', P.busTo, P.silnicaFrom, 'asphalt', 'pavement', 'railing', true),
  section('most', P.silnicaFrom, P.silnicaTo, 'asphalt', 'deck', 'bridge', true),
  section('ixWiekow', P.silnicaTo, P.warszawska, 'asphalt', 'pavement', 'railing', true),
  section('warszawska', P.warszawska, P.koronaTo, 'asphalt', 'pavement', 'railing', true),
  section('szydlowek', P.koronaTo, P.szydlowek, 'asphalt', 'verge', 'guardrail', true),
  section('domaniowka', P.szydlowek, P.orzeszkowej, 'asphaltOld', 'pavement', 'railing'),
  section('orzeszkowej', P.orzeszkowej, P.orzeszkowejTo, 'asphaltOld', 'pavement', 'railing', true),
  section('solidarnosci', P.orzeszkowejTo, P.ixWiekow, 'asphalt', 'verge', 'guardrail', true),
  section('starodomaszowska', P.ixWiekow, P.bodzentynska, 'asphalt', 'pavement', 'railing', true),
  section('bodzentynska', P.bodzentynska, P.rynekFrom, 'setts', 'pavement', 'railing'),
  section('meta', P.rynekFrom, 1, 'setts', 'pavement', 'crowd'),
];

const BLUE = '#1d4f9c';
const GREEN = '#0f6b3c';
const WHITE = '#ffffff';
const street = (at: number, side: 1 | -1, ...text: string[]): Sign => ({
  at,
  side,
  w: 2.2,
  h: 0.42 * text.length + 0.1,
  y: 2.4,
  bg: BLUE,
  fg: WHITE,
  text,
});
const board = (at: number, side: 1 | -1, text: string[], bg = GREEN, w = 3.4): Sign => ({
  at,
  side,
  w,
  h: 0.62 * text.length + 0.15,
  y: 2.3,
  bg,
  fg: WHITE,
  text,
});

const SIGNS: Sign[] = [
  street(0.006, -1, 'Rynek'),
  street(0.0182, 1, 'ul. Duża'),
  street(P.sienkiewicza + 0.0015, -1, 'ul. Sienkiewicza'),
  street(P.artystowFrom, 1, 'Plac Artystów'),
  street(P.bridgeTo + 0.002, -1, 'ul. Sienkiewicza'),
  board(P.stationSquare - 0.004, 1, ['Kielce Główne', '← Dworzec PKP'], BLUE, 3.2),
  street(P.zelazna + 0.004, -1, 'ul. Żelazna'),
  board(P.busFrom - 0.012, -1, ['Dworzec', 'Autobusowy →'], BLUE, 3),
  street(P.czarnowska + 0.003, -1, 'ul. Czarnowska'),
  board(P.rondoFrom - 0.006, -1, ['al. IX Wieków Kielc ↑', '← ul. 1 Maja']),
  street(P.silnicaTo + 0.004, -1, 'al. IX Wieków Kielc'),
  board(P.warszawska - 0.018, 1, ['← Warszawa 7', '← Galeria Korona']),
  street(P.warszawska + 0.003, -1, 'ul. Warszawska'),
  board(P.tysiaclecia - 0.008, -1, ['Politechnika ↑', 'Warszawa 7 ↑']),
  board(P.politechnika - 0.012, -1, ['Politechnika', 'Świętokrzyska'], BLUE, 3.2),
  board(P.s74 - 0.012, -1, ['↑ Szydłówek', 'S74 Lublin →']),
  board(P.szydlowek - 0.01, -1, ['Słoneczne', 'Wzgórze →'], GREEN, 3),
  street(P.szydlowek + 0.004, -1, 'ul. Szydłówek Górny'),
  street(P.orzeszkowej + 0.002, -1, 'ul. Orzeszkowej'),
  board(P.orzeszkowej + 0.009, 1, ['Osiedle', 'Słoneczne Wzgórze'], BLUE, 3.4),
  street(P.school - 0.004, 1, 'ul. Orzeszkowej'),
  street(P.orzeszkowejTo - 0.006, -1, 'ul. Orzeszkowej'),
  street(P.orzeszkowejTo + 0.006, 1, 'al. Solidarności'),
  board(P.echoFrom - 0.02, -1, ['Galeria Echo →', 'Centrum ↑']),
  board(P.echoTo + 0.02, -1, ['Centrum ↑', 'Kraków 73 ↑']),
  board(P.ixWiekow - 0.012, -1, ['Centrum →', '← Sandomierz 73']),
  street(P.bodzentynska + 0.003, -1, 'ul. Bodzentyńska'),
];

/** How the lap through Kielce is dressed. */
export const KIELCE: Town = {
  map: MAP,
  grid: {
    minX: -2540,
    minZ: -3890,
    size: 6120,
    step: 12,
    grow: 1.18,
    maxStep: 90,
    inner: { minX: -930, maxX: 1990, minZ: -2030, maxZ: 250 },
  },
  paint: { x: -930, z: -2030, w: 2930, h: 2260, px: 4096 },
  sections: SECTIONS,
  bridges: {
    sienkiewicza: { from: P.bridgeFrom, to: P.bridgeTo, deep: 0.7 },
    ixWiekow: { from: P.silnicaFrom, to: P.silnicaTo, deep: 0.9 },
  },
  crossings: [],
  zebras: [
    P.paderewskiego,
    P.stationSquare + 0.002,
    P.czarnowska + 0.006,
    P.rondoFrom - 0.004,
    P.nowySwiat,
    P.warszawska + 0.002,
    P.koronaTo - 0.004,
    P.tysiaclecia - 0.003,
    P.s74 - 0.005,
    P.szydlowek - 0.005,
    P.orzeszkowej + 0.004,
    P.school,
    P.orzeszkowejTo - 0.004,
    P.echoFrom - 0.002,
    P.bodzentynska - 0.003,
  ],
  green: [
    [P.koronaTo, P.szydlowek - 0.005],
    [P.orzeszkowejTo + 0.005, P.ixWiekow - 0.005],
  ],
  grass: [
    [P.koronaTo + 0.002, P.s74 - 0.006],
    [P.s74 + 0.008, P.szydlowek - 0.006],
    [P.orzeszkowejTo + 0.005, P.echoFrom - 0.003],
    [P.echoFrom + 0.01, P.ixWiekow - 0.006],
  ],
  trees: [
    // The Rynek's trees, and those of Plac Artystów.
    [44, -14, 'lime', 34],
    [52, -6, 'lime', 34],
    [36, 6, 'lime', 34],
    [44, 14, 'lime', 34],
    [60, -14, 'lime', 34],
    [-11, -44, 'park', 52],
  ],
  treeless: [],
  lamps: [
    { from: 0.004, to: P.sienkiewicza, step: 24, kind: 'lantern' },
    { from: P.sienkiewicza, to: P.bridgeFrom, step: 19, kind: 'crook' },
    { from: P.bridgeTo, to: P.stationSquare, step: 19, kind: 'crook' },
    { from: P.stationSquare, to: P.szydlowek, step: 33, kind: 'tall' },
    { from: P.szydlowek, to: P.orzeszkowejTo, step: 30, kind: 'tall' },
    { from: P.orzeszkowejTo, to: P.bodzentynska, step: 36, kind: 'tall' },
    { from: P.bodzentynska, to: 1, step: 24, kind: 'lantern' },
  ],
  poles: [],
  busStops: [
    [P.zelazna + 0.012, -1],
    [P.czarnowska + 0.009, 1],
    [P.nowySwiat + 0.012, -1],
    [P.warszawska + 0.022, 1],
    [P.politechnika - 0.004, -1],
    [P.s74 + 0.03, -1],
    [P.orzeszkowej + 0.018, -1],
    [P.school + 0.012, 1],
    [P.echoTo - 0.006, -1],
  ],
  balconies: true,
  wash: 'rgba(130,142,104,0.22)',
  patches: [
    [-672, -461, 63, '#6f7072'], // the bus station's stands
    [-672, -461, 45, '#bdb9ae'],
    [-722, -410, 26, '#b9b4a8'],
    [-845, -282, 34, '#c2bdb2'], // the square in front of Kielce Główne
    [240, -470, 22, '#c4c0b6'], // Galeria Korona's plaza
  ],
  shops: [
    {
      on: [0, 1],
      names: [
        ['#0f6b3c', '#ffffff', 'APTEKA'],
        ['#7a4a26', '#fff3d6', 'PIEKARNIA'],
        ['#23364f', '#ffffff', 'KSIĘGARNIA'],
        ['#f4efe2', '#a3264a', 'KWIACIARNIA'],
        ['#3a2a22', '#f0dcb4', 'KAWIARNIA'],
        ['#f2c6d2', '#7c2140', 'LODY'],
        ['#ffffff', '#1d4f9c', 'OPTYK'],
        ['#1b1e21', '#e9e4d8', 'FRYZJER'],
        ['#20262b', '#d9b95c', 'JUBILER'],
        ['#8c2f2f', '#ffffff', 'OBUWIE'],
        ['#ece4d0', '#5a3a22', 'PIEROGARNIA'],
        ['#2f5d4a', '#f4efe2', 'ANTYKWARIAT'],
        ['#c8202f', '#ffffff', 'PIZZERIA'],
        ['#e4dccb', '#2b2f33', 'ODZIEŻ'],
        ['#16315f', '#ffffff', 'FOTO'],
        ['#6b2f4a', '#ffffff', 'PASMANTERIA'],
        ['#d98a2b', '#2b1d10', 'CUKIERNIA'],
        ['#4b6b3a', '#ffffff', 'ZIELARNIA'],
      ],
    },
  ],
  parked: [
    [P.zelazna + 0.004, P.busFrom - 0.004, -1],
    [P.orzeszkowej + 0.004, P.orzeszkowejTo - 0.006, 0],
    [P.bodzentynska + 0.003, P.rynekFrom - 0.003, 0],
  ],
  carParks: 0.62,
  people: [
    [0, P.sienkiewicza, 7],
    [P.sienkiewicza, P.stationSquare, 8],
    [P.stationSquare, P.busTo, 17],
    [P.busTo, P.koronaTo, 26],
    [P.koronaTo, P.szydlowek, 60],
    [P.szydlowek, P.orzeszkowejTo, 24],
    [P.orzeszkowejTo, P.bodzentynska, 55],
    [P.bodzentynska, P.rynekFrom, 15],
    [P.rynekFrom, 1, 6],
  ],
  signs: SIGNS,
  letters: LETTERS,
  banners: [
    ['#c8202f', '#ffffff', 'KIELCE'],
    ['#ffffff', '#1d4f9c', 'KART GP'],
    ['#f2c230', '#20262b', 'KIELCE 2026'],
    ['#1d4f9c', '#ffffff', 'RYNEK · SIENKIEWKA · DWORZEC'],
    ['#0f6b3c', '#ffffff', 'SŁONECZNE WZGÓRZE'],
  ],
  // Lines 8 and 73, calling at Kielce Główne.
  trains: [{ from: [-1040, 60], to: [-760, -1000], halt: [-930, -290], trim: [20, 20] }],
  flow: [-0.35, 0.94],
  // The television mast on Święty Krzyż.
  mast: { peak: 'lysaGora', height: 180 },
  landmarks: buildLandmarks,
};
