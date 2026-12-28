import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { shopPlaces, signPlace } from '../real-town/props';
import type { FreeGround } from '../real-town/place';
import { beam } from '../real-town/masonry';
import type { Town } from '../real-town/spec';
import { paint } from '../real-town/textures';
import type { ShopFront } from '../real-town/town';
import type { Track } from '../track';
import type { HdMasonry } from './masonry';
import { fontFamily, type FontName } from './names';

/**
 * What hangs over the shops of the Rynek and Sienkiewicza. No two trades look alike: painted
 * boards, lit plastic boxes, letters fixed to the wall, names on awnings, and signs that stick out
 * over the pavement. The shops are made up.
 */

type Icon =
  | 'cross'
  | 'pretzel'
  | 'book'
  | 'flower'
  | 'cup'
  | 'cone'
  | 'glasses'
  | 'scissors'
  | 'diamond'
  | 'shoe'
  | 'camera'
  | 'leaf'
  | 'cake'
  | 'pizza'
  | 'coins'
  | 'button';

interface Design {
  /** Shops of one trade keep away from each other. */
  trade: string;
  text: string;
  sub?: string;
  font: FontName;
  /** A painted board, one with round ends, a lit box, or nothing behind the letters. */
  kind: 'board' | 'plate' | 'box' | 'letters';
  bg: string;
  fg: string;
  /** A line round the board. */
  trim?: string;
  wood?: true;
  /** Coloured ends, as of a flag. */
  ends?: [string, string];
  icon?: Icon;
  /** Width and height (m). */
  size: [number, number];
  /** A sign over the pavement: its shape, ground and picture. */
  blade?: [shape: 'round' | 'square' | 'cross' | 'oval', bg: string, fg: string, icon: Icon];
  /** Stripes of an awning, and the name on its edge. */
  awning?: [number, number];
  valance?: [text: string, colour: string];
}

const GOLD = 'gold';

/** The seed by which the shops get their signs: one that uses all of them, none too often. */
export const DEAL = 9;

export const DESIGNS: Design[] = [
  {
    trade: 'apteka',
    text: 'APTEKA',
    sub: 'leki · zioła · kosmetyki',
    font: 'poppins',
    kind: 'box',
    bg: '#fbfcfa',
    fg: '#0b7a43',
    icon: 'cross',
    size: [4.6, 0.74],
    blade: ['cross', '#0f9a52', '#ffffff', 'cross'],
  },
  {
    trade: 'apteka',
    text: 'Apteka Rynkowa',
    font: 'cinzel',
    kind: 'letters',
    bg: '',
    fg: GOLD,
    size: [4.4, 0.52],
    blade: ['cross', '#0f9a52', '#ffffff', 'cross'],
  },
  {
    trade: 'piekarnia',
    text: 'Piekarnia',
    sub: 'chleb na zakwasie',
    font: 'bree-serif',
    kind: 'board',
    bg: '#6a4022',
    fg: '#fbe9c4',
    trim: '#c99a55',
    wood: true,
    icon: 'pretzel',
    size: [4.2, 0.74],
    blade: ['round', '#f6e3bd', '#6a4022', 'pretzel'],
  },
  {
    trade: 'piekarnia',
    text: 'Chleb i bułki',
    font: 'kaushan-script',
    kind: 'letters',
    bg: '',
    fg: '#5b341a',
    size: [3.3, 0.56],
    awning: [0xe9d9b8, 0x9a6a3a],
    valance: ['chleb · bułki · drożdżówki', '#4a2a14'],
  },
  {
    trade: 'ksiegarnia',
    text: 'KSIĘGARNIA',
    font: 'playfair-display',
    kind: 'board',
    bg: '#1d2f4a',
    fg: '#f3ead4',
    trim: '#c9a75c',
    icon: 'book',
    size: [4.8, 0.66],
  },
  {
    trade: 'ksiegarnia',
    text: 'książki i mapy',
    font: 'poppins',
    kind: 'letters',
    bg: '',
    fg: '#c5262e',
    size: [3.9, 0.52],
    blade: ['square', '#c5262e', '#ffffff', 'book'],
  },
  {
    trade: 'kwiaciarnia',
    text: 'Kwiaty',
    font: 'pacifico',
    kind: 'plate',
    bg: '#f7f1e6',
    fg: '#b3305c',
    trim: '#7fa46a',
    icon: 'flower',
    size: [2.6, 0.6],
    awning: [0x4f7f4a, 0xf2efe4],
  },
  {
    trade: 'kawiarnia',
    text: 'Kawiarnia',
    font: 'lobster',
    kind: 'letters',
    bg: '',
    fg: '#3a2015',
    size: [3.1, 0.6],
    blade: ['round', '#3a2015', '#f4e3c6', 'cup'],
    awning: [0x3d2a20, 0x3d2a20],
    valance: ['kawa · herbata · ciastko', '#f0dcb4'],
  },
  {
    trade: 'kawiarnia',
    text: 'KAWA NA WYNOS',
    font: 'oswald',
    kind: 'board',
    bg: '#22262a',
    fg: '#f3f1ea',
    trim: '#55595d',
    icon: 'cup',
    size: [3.8, 0.56],
    blade: ['square', '#22262a', '#f3f1ea', 'cup'],
  },
  {
    trade: 'lody',
    text: 'Lody',
    sub: 'naturalne, z Kielc',
    font: 'pacifico',
    kind: 'plate',
    bg: '#f7c9d6',
    fg: '#a01f4f',
    trim: '#ffffff',
    icon: 'cone',
    size: [2.6, 0.62],
    blade: ['round', '#fff4f7', '#c13b6b', 'cone'],
    awning: [0xf2b7c8, 0xfaf3ef],
  },
  {
    trade: 'optyk',
    text: 'optyk',
    sub: 'badanie wzroku',
    font: 'poppins',
    kind: 'box',
    bg: '#ffffff',
    fg: '#1d57a5',
    icon: 'glasses',
    size: [3.6, 0.7],
    blade: ['oval', '#1d57a5', '#ffffff', 'glasses'],
  },
  {
    trade: 'fryzjer',
    text: 'FRYZJER',
    sub: 'damsko-męski',
    font: 'oswald',
    kind: 'letters',
    bg: '',
    fg: '#17191c',
    size: [3, 0.62],
    blade: ['round', '#17191c', '#f1eee6', 'scissors'],
  },
  {
    trade: 'fryzjer',
    text: 'Studio Fryzur',
    font: 'kaushan-script',
    kind: 'board',
    bg: '#c9c2d6',
    fg: '#3c2750',
    icon: 'scissors',
    size: [4, 0.66],
  },
  {
    trade: 'jubiler',
    text: 'JUBILER',
    font: 'cinzel',
    kind: 'board',
    bg: '#111315',
    fg: GOLD,
    trim: '#a57f35',
    icon: 'diamond',
    size: [3.7, 0.62],
  },
  {
    trade: 'jubiler',
    text: 'Złoto · Srebro · Zegarki',
    font: 'playfair-display',
    kind: 'letters',
    bg: '',
    fg: GOLD,
    size: [4.7, 0.46],
    blade: ['oval', '#111315', '#e0bd67', 'diamond'],
  },
  {
    trade: 'obuwie',
    text: 'OBUWIE',
    font: 'righteous',
    kind: 'box',
    bg: '#c4242c',
    fg: '#ffffff',
    icon: 'shoe',
    size: [4.4, 0.72],
  },
  {
    trade: 'pierogi',
    text: 'Pierogarnia',
    font: 'kaushan-script',
    kind: 'board',
    bg: '#f1e6cc',
    fg: '#a3231f',
    trim: '#a3231f',
    wood: true,
    size: [3.8, 0.6],
    awning: [0xa93a30, 0xf1e6cc],
  },
  {
    trade: 'antyki',
    text: 'ANTYKWARIAT',
    font: 'cinzel',
    kind: 'board',
    bg: '#24493a',
    fg: '#efe3c2',
    trim: '#b89a56',
    icon: 'book',
    size: [4.8, 0.64],
    blade: ['oval', '#24493a', '#efe3c2', 'book'],
  },
  {
    trade: 'pizzeria',
    text: 'Pizzeria',
    font: 'lobster',
    kind: 'board',
    bg: '#f8f4ea',
    fg: '#c2242b',
    ends: ['#1c7c46', '#c2242b'],
    icon: 'pizza',
    size: [3.8, 0.6],
    awning: [0xc2352f, 0xf6f1e6],
  },
  {
    trade: 'odziez',
    text: 'Moda Damska',
    font: 'abril-fatface',
    kind: 'letters',
    bg: '',
    fg: '#1b1b1d',
    size: [4.2, 0.54],
  },
  {
    trade: 'odziez',
    text: 'TANIA ODZIEŻ',
    sub: 'dostawa w każdy wtorek',
    font: 'oswald',
    kind: 'box',
    bg: '#ffd21f',
    fg: '#16181b',
    size: [4.9, 0.76],
  },
  {
    trade: 'foto',
    text: 'FOTO',
    sub: 'zdjęcia do dokumentów',
    font: 'righteous',
    kind: 'box',
    bg: '#f6b21b',
    fg: '#b3161f',
    icon: 'camera',
    size: [4, 0.74],
    blade: ['square', '#b3161f', '#ffd97a', 'camera'],
  },
  {
    trade: 'pasmanteria',
    text: 'Pasmanteria',
    font: 'bree-serif',
    kind: 'plate',
    bg: '#6d3352',
    fg: '#f8e8ee',
    trim: '#d9a9bd',
    icon: 'button',
    size: [4, 0.66],
  },
  {
    trade: 'cukiernia',
    text: 'Cukiernia',
    font: 'lobster',
    kind: 'letters',
    bg: '',
    fg: '#8c2348',
    size: [3.2, 0.66],
    blade: ['round', '#fbeef0', '#8c2348', 'cake'],
  },
  {
    trade: 'cukiernia',
    text: 'Torty i ciasta',
    sub: 'cukiernia od pokoleń',
    font: 'playfair-display',
    kind: 'board',
    bg: '#e6b66a',
    fg: '#4a2412',
    trim: '#fff3da',
    icon: 'cake',
    size: [4.2, 0.64],
    awning: [0xd99a4e, 0xfaeed6],
  },
  {
    trade: 'zielarnia',
    text: 'zielarnia',
    font: 'bree-serif',
    kind: 'plate',
    bg: '#dfe8c9',
    fg: '#3f6430',
    trim: '#6f9457',
    icon: 'leaf',
    size: [3.5, 0.68],
    blade: ['round', '#3f6430', '#eef3dd', 'leaf'],
  },
  {
    trade: 'spozywczy',
    text: 'DELIKATESY',
    sub: 'warzywa · nabiał · wędliny',
    font: 'oswald',
    kind: 'box',
    bg: '#f7f8f5',
    fg: '#c81e28',
    ends: ['#1f8a45', '#1f8a45'],
    size: [5, 0.76],
  },
  {
    trade: 'restauracja',
    text: 'RESTAURACJA',
    font: 'playfair-display',
    kind: 'letters',
    bg: '',
    fg: '#2a2320',
    size: [4.3, 0.46],
    awning: [0x5e1f2c, 0x5e1f2c],
    valance: ['kuchnia polska', '#f0d9a8'],
  },
  {
    trade: 'kantor',
    text: 'KANTOR',
    sub: '€  $  £  wymiana walut',
    font: 'poppins',
    kind: 'box',
    bg: '#17395f',
    fg: '#ffd84a',
    icon: 'coins',
    size: [3.7, 0.72],
    blade: ['square', '#17395f', '#ffd84a', 'coins'],
  },
  {
    trade: 'herbata',
    text: 'Herbaty świata',
    font: 'abril-fatface',
    kind: 'board',
    bg: '#1f6a6c',
    fg: '#f6ead0',
    trim: '#e0b45c',
    icon: 'leaf',
    size: [4.3, 0.64],
  },
];

// --- the pictures ------------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;

/** A cell of the texture for each board and each valance, and square ones for the signs. */
const CELL: [number, number] = [1024, 160];
const BLADE = 256;
const COLS = 2;
const PER_ROW = (CELL[0] * COLS) / BLADE;
const valances = DESIGNS.flatMap((d, i) => (d.valance ? [i] : []));
const blades = DESIGNS.flatMap((d, i) => (d.blade ? [i] : []));
const CELLS = DESIGNS.length + valances.length;
const LONG = Math.ceil(CELLS / COLS) * CELL[1];
const WIDE = CELL[0] * COLS;
const HIGH = LONG + Math.ceil(blades.length / PER_ROW) * BLADE;

type Box = [x: number, y: number, w: number, h: number];
const cell = (i: number): Box => [
  (i % COLS) * CELL[0],
  Math.floor(i / COLS) * CELL[1],
  CELL[0],
  CELL[1],
];
const bladeCell = (i: number): Box => [
  (i % PER_ROW) * BLADE,
  LONG + Math.floor(i / PER_ROW) * BLADE,
  BLADE,
  BLADE,
];

const gold = (c: Ctx, h: number) => {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f6e3a4');
  g.addColorStop(0.45, '#d3a647');
  g.addColorStop(0.55, '#a87a28');
  g.addColorStop(1, '#e8c772');
  return g;
};

/** Pictures of what is sold, about 2 × 2 round the middle. */
const ICONS: Record<Icon, (c: Ctx, bg: string) => void> = {
  cross(c) {
    c.fillRect(-0.3, -0.9, 0.6, 1.8);
    c.fillRect(-0.9, -0.3, 1.8, 0.6);
  },
  pretzel(c) {
    c.lineWidth = 0.24;
    c.beginPath();
    c.moveTo(-0.45, 0.72);
    c.bezierCurveTo(0.2, 0.35, 1.05, -0.05, 0.75, -0.55);
    c.bezierCurveTo(0.5, -0.95, 0.05, -0.75, 0, -0.35);
    c.bezierCurveTo(-0.05, -0.75, -0.5, -0.95, -0.75, -0.55);
    c.bezierCurveTo(-1.05, -0.05, -0.2, 0.35, 0.45, 0.72);
    c.stroke();
  },
  book(c, bg) {
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(0, -0.5);
      c.quadraticCurveTo(s * 0.45, -0.8, s * 0.95, -0.6);
      c.lineTo(s * 0.95, 0.5);
      c.quadraticCurveTo(s * 0.45, 0.3, 0, 0.62);
      c.fill();
    }
    c.fillStyle = bg;
    c.fillRect(-0.045, -0.5, 0.09, 1.1);
    for (const s of [-1, 1])
      for (const y of [-0.3, -0.05, 0.2]) c.fillRect(s * 0.5 - 0.28, y - 0.03, 0.56, 0.07);
  },
  flower(c, bg) {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      c.beginPath();
      c.arc(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.36, 0, 7);
      c.fill();
    }
    c.fillStyle = bg;
    c.beginPath();
    c.arc(0, 0, 0.27, 0, 7);
    c.fill();
  },
  cup(c) {
    c.beginPath();
    c.moveTo(-0.7, -0.2);
    c.lineTo(0.45, -0.2);
    c.quadraticCurveTo(0.45, 0.6, -0.12, 0.62);
    c.quadraticCurveTo(-0.7, 0.6, -0.7, -0.2);
    c.fill();
    c.fillRect(-0.85, 0.7, 1.45, 0.12);
    c.lineWidth = 0.13;
    c.beginPath();
    c.arc(0.5, 0.08, 0.25, -1.5, 1.7);
    c.stroke();
    for (const x of [-0.4, -0.05, 0.3]) {
      c.beginPath();
      c.moveTo(x - 0.05, -0.36);
      c.quadraticCurveTo(x + 0.15, -0.55, x - 0.05, -0.68);
      c.quadraticCurveTo(x - 0.2, -0.8, x - 0.02, -0.95);
      c.lineWidth = 0.09;
      c.stroke();
    }
  },
  cone(c, bg) {
    for (const [x, y] of [
      [-0.32, -0.25],
      [0.32, -0.25],
      [0, -0.62],
    ]) {
      c.beginPath();
      c.arc(x, y, 0.36, 0, 7);
      c.fill();
    }
    c.fillStyle = bg;
    c.fillRect(-0.7, -0.02, 1.4, 0.07);
    c.fillStyle = '#c98a45';
    c.beginPath();
    c.moveTo(-0.52, 0.05);
    c.lineTo(0.52, 0.05);
    c.lineTo(0, 1);
    c.fill();
  },
  glasses(c) {
    c.lineWidth = 0.15;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.ellipse(s * 0.5, 0.05, 0.38, 0.33, 0, 0, 7);
      c.stroke();
      c.beginPath();
      c.moveTo(s * 0.86, -0.05);
      c.lineTo(s * 0.98, -0.3);
      c.stroke();
    }
    c.beginPath();
    c.arc(0, 0.02, 0.14, Math.PI, 0);
    c.stroke();
  },
  scissors(c) {
    c.lineWidth = 0.15;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.arc(s * 0.42, 0.62, 0.24, 0, 7);
      c.stroke();
      c.beginPath();
      c.moveTo(s * 0.3, 0.42);
      c.lineTo(-s * 0.34, -0.92);
      c.stroke();
    }
  },
  diamond(c, bg) {
    c.beginPath();
    for (const [x, y] of [
      [-0.5, -0.6],
      [0.5, -0.6],
      [0.92, -0.12],
      [0, 0.85],
      [-0.92, -0.12],
    ])
      c.lineTo(x, y);
    c.fill();
    c.strokeStyle = bg;
    c.lineWidth = 0.06;
    c.beginPath();
    c.moveTo(-0.92, -0.12);
    c.lineTo(0.92, -0.12);
    for (const x of [-0.34, 0.34]) {
      c.moveTo(0, 0.85);
      c.lineTo(x, -0.12);
      c.lineTo(0, -0.6);
    }
    c.stroke();
  },
  shoe(c) {
    c.beginPath();
    c.moveTo(-0.95, -0.55);
    c.quadraticCurveTo(-0.5, -0.35, -0.2, -0.05);
    c.quadraticCurveTo(0.3, 0.3, 0.9, 0.3);
    c.quadraticCurveTo(1.05, 0.5, 0.85, 0.55);
    c.lineTo(0.1, 0.55);
    c.quadraticCurveTo(-0.45, 0.3, -0.72, 0.05);
    c.lineTo(-0.8, 0.55);
    c.lineTo(-0.9, 0.55);
    c.fill();
  },
  camera(c, bg) {
    c.beginPath();
    c.roundRect(-0.95, -0.45, 1.9, 1.15, 0.16);
    c.roundRect(-0.4, -0.72, 0.8, 0.4, 0.1);
    c.fill();
    c.strokeStyle = bg;
    c.lineWidth = 0.13;
    c.beginPath();
    c.arc(0, 0.12, 0.34, 0, 7);
    c.stroke();
  },
  leaf(c, bg) {
    c.beginPath();
    c.moveTo(-0.75, 0.75);
    c.bezierCurveTo(-0.95, -0.4, -0.1, -0.95, 0.85, -0.85);
    c.bezierCurveTo(0.95, 0.2, 0.35, 0.95, -0.75, 0.75);
    c.fill();
    c.strokeStyle = bg;
    c.lineWidth = 0.08;
    c.beginPath();
    c.moveTo(-0.75, 0.75);
    c.quadraticCurveTo(0, 0.1, 0.55, -0.55);
    c.stroke();
  },
  cake(c, bg) {
    c.beginPath();
    c.roundRect(-0.85, -0.05, 1.7, 0.8, 0.08);
    c.roundRect(-0.55, -0.5, 1.1, 0.4, 0.08);
    c.fill();
    c.beginPath();
    c.arc(0, -0.72, 0.17, 0, 7);
    c.fill();
    c.strokeStyle = bg;
    c.lineWidth = 0.09;
    c.beginPath();
    for (let k = 0; k < 5; k++) c.arc(-0.68 + k * 0.34, 0.12, 0.17, Math.PI, 0, true);
    c.stroke();
  },
  pizza(c, bg) {
    c.beginPath();
    c.moveTo(0, 0.95);
    c.lineTo(-0.72, -0.55);
    c.quadraticCurveTo(0, -0.95, 0.72, -0.55);
    c.fill();
    c.fillStyle = bg;
    for (const [x, y, r] of [
      [-0.24, -0.32, 0.15],
      [0.27, -0.22, 0.13],
      [0, 0.25, 0.13],
    ]) {
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
    }
  },
  coins(c, bg) {
    for (const [x, y] of [
      [-0.3, 0.22],
      [0.34, -0.2],
    ]) {
      c.beginPath();
      c.arc(x, y, 0.6, 0, 7);
      c.fill();
      c.strokeStyle = bg;
      c.lineWidth = 0.08;
      c.beginPath();
      c.arc(x, y, 0.45, 0, 7);
      c.stroke();
    }
  },
  button(c, bg) {
    c.beginPath();
    c.arc(0, 0, 0.8, 0, 7);
    c.fill();
    c.strokeStyle = c.fillStyle = bg;
    c.lineWidth = 0.07;
    c.beginPath();
    c.arc(0, 0, 0.58, 0, 7);
    c.stroke();
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      c.beginPath();
      c.arc(x * 0.18, y * 0.18, 0.09, 0, 7);
      c.fill();
    }
  },
};

function icon(
  c: Ctx,
  name: Icon,
  x: number,
  y: number,
  r: number,
  fg: Ctx['fillStyle'],
  bg: string,
) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.fillStyle = c.strokeStyle = fg;
  c.lineCap = c.lineJoin = 'round';
  ICONS[name](c, bg);
  c.restore();
}

/** Words as large as they fit into a box, whose middle is at (x, y). */
function words(c: Ctx, text: string, font: FontName, x: number, y: number, w: number, h: number) {
  const face = (size: number) => (c.font = `${size}px ${fontFamily(font)}`);
  face(100);
  const m = c.measureText(text);
  const [up, down] = [m.actualBoundingBoxAscent, m.actualBoundingBoxDescent];
  const size = Math.min((h / (up + down)) * 100, (w / m.width) * 100);
  face(size);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.fillText(text, x, y + ((up - down) / 2) * (size / 100));
}

/** Everything here is in centimetres. */
function board(c: Ctx, d: Design): void {
  const [w, h] = d.size.map((v) => v * 100);
  const fg = d.fg === GOLD ? gold(c, h) : d.fg;
  const edge = d.fg === GOLD ? '#a87a28' : d.fg;
  const shape = () => {
    c.beginPath();
    if (d.kind === 'plate') c.roundRect(0.6, 0.6, w - 1.2, h - 1.2, h / 2);
    else c.rect(-1, -1, w + 2, h + 2);
  };
  if (d.kind === 'letters') {
    // (Too faint to be drawn, but it keeps the letters' edges from going dark.)
    c.globalAlpha = 0.04;
    c.fillStyle = edge;
    c.fillRect(0, 0, w, h);
    c.globalAlpha = 1;
  } else {
    c.save();
    c.fillStyle = d.bg;
    shape();
    c.fill();
    c.clip();
    if (d.wood) {
      const rnd = mulberry32(d.text.length * 77);
      for (let y = 0; y < h; y += 1.1) {
        c.fillStyle = `rgba(${rnd() < 0.5 ? '30,16,6' : '255,236,200'},${0.03 + rnd() * 0.1})`;
        c.fillRect(0, y, w, 0.5 + rnd());
      }
      c.fillStyle = 'rgba(20,10,4,0.45)';
      for (const f of [0.33, 0.66]) c.fillRect(0, h * f, w, 0.6);
    }
    if (d.kind === 'box') {
      // Tubes behind the plastic, brightest in the middle, and an aluminium frame.
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(0,0,0,0.16)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.1)');
      g.addColorStop(1, 'rgba(0,0,0,0.2)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    if (d.ends) {
      const e = w * 0.055;
      d.ends.forEach((hex, i) => {
        c.fillStyle = hex;
        c.fillRect(i ? w - e : 0, 0, e, h);
      });
    }
    c.restore();
    if (d.kind === 'box') {
      c.strokeStyle = '#a9adb0';
      c.lineWidth = 5;
      c.strokeRect(0, 0, w, h);
    } else if (d.trim) {
      c.strokeStyle = d.trim;
      for (const [inset, line] of d.kind === 'plate'
        ? [[3, 2.2]]
        : [
            [4, 1.8],
            [7, 0.7],
          ]) {
        c.lineWidth = line;
        c.beginPath();
        c.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, d.kind === 'plate' ? h / 2 : 2);
        c.stroke();
      }
    }
  }
  // An icon at the left end, and the words in what is left.
  let left =
    d.kind === 'letters' ? 2 : h * (d.kind === 'plate' ? 0.32 : 0.2) + (d.ends ? w * 0.055 : 0);
  const right = w - left;
  if (d.icon) {
    const r = h * 0.29;
    icon(c, d.icon, left + r * 1.15, h / 2, r, fg, d.bg);
    left += r * 2.6;
  }
  c.fillStyle = fg;
  const [x, room] = [(left + right) / 2, right - left];
  const tall = d.kind === 'letters' ? 0.94 : 0.62;
  if (d.sub) {
    words(c, d.text, d.font, x, h * (d.kind === 'letters' ? 0.33 : 0.4), room, h * (tall - 0.2));
    words(c, d.sub, 'poppins', x, h * 0.79, room * 0.92, h * 0.17);
  } else words(c, d.text, d.font, x, h / 2, room, h * tall);
}

/** A sign that sticks out over the pavement; two units wide. */
function blade(c: Ctx, [shape, bg, fg, what]: NonNullable<Design['blade']>): void {
  c.globalAlpha = 0.04;
  c.fillStyle = bg;
  c.fillRect(-1, -1, 2, 2);
  c.globalAlpha = 1;
  const outline = (inset: number) => {
    const r = 0.97 - inset;
    c.beginPath();
    if (shape === 'round') c.arc(0, 0, r, 0, 7);
    else if (shape === 'oval') c.ellipse(0, 0, r, r * 0.72, 0, 0, 7);
    else if (shape === 'square') c.roundRect(-r, -r, 2 * r, 2 * r, 0.12);
    else {
      const a = 0.36 - inset * 0.8;
      for (const [x, y] of [
        [-a, -r],
        [a, -r],
        [a, -a],
        [r, -a],
        [r, a],
        [a, a],
        [a, r],
        [-a, r],
        [-a, a],
        [-r, a],
        [-r, -a],
        [-a, -a],
      ])
        c.lineTo(x, y);
      c.closePath();
    }
  };
  outline(0);
  c.fill();
  c.strokeStyle = fg;
  c.lineWidth = 0.05;
  outline(0.09);
  c.stroke();
  if (shape !== 'cross') icon(c, what, 0, 0, shape === 'oval' ? 0.5 : 0.6, fg, bg);
}

function picture(scale: number): THREE.Texture {
  return paint(
    WIDE,
    HIGH,
    (c) => {
      const within = ([x, y, w, h]: Box, [a, b]: [number, number], draw: () => void) => {
        c.save();
        c.beginPath();
        c.rect(x, y, w, h);
        c.clip();
        c.translate(x, y);
        c.scale(w / a, h / b);
        draw();
        c.restore();
      };
      DESIGNS.forEach((d, i) =>
        within(cell(i), [d.size[0] * 100, d.size[1] * 100], () => board(c, d)),
      );
      valances.forEach((i, k) =>
        within(cell(DESIGNS.length + k), [VALANCE[0] * 100, VALANCE[1] * 100], () => {
          const [text, fg] = DESIGNS[i].valance!;
          c.fillStyle = fg;
          c.globalAlpha = 0.04;
          c.fillRect(0, 0, 999, 99);
          c.globalAlpha = 1;
          words(
            c,
            text,
            'poppins',
            VALANCE[0] * 50,
            VALANCE[1] * 50,
            VALANCE[0] * 90,
            VALANCE[1] * 76,
          );
        }),
      );
      blades.forEach((i, k) =>
        within(bladeCell(k), [2, 2], () => {
          c.translate(1, 1);
          blade(c, DESIGNS[i].blade!);
        }),
      );
    },
    { repeat: false, fallback: 0x8a8378, scale },
  );
}

// --- the shops ---------------------------------------------------------------------------------

/** Over the shop windows and under the moulding: the middle of the boards (m above the floor). */
const MIDDLE = 3.07;
/** A board with an awning under it moves up as far as this. */
const TOP = 3.42;
/** The words on the edge of an awning. */
const VALANCE: [number, number] = [2.6, 0.17];
const AWNING = { drop: 0.48, out: 1.2, edge: 0.24 };

/** Boards, awnings and signs of all shops along the lap. */
export function buildBoards(
  m: HdMasonry,
  t: Track,
  town: Town,
  fronts: ShopFront[],
  parades: ShopFront[],
  free: FreeGround,
  /** How sharp their picture is. */
  scale = 1,
): { mesh: THREE.Mesh; textures: THREE.Texture[] } {
  const [pos, uv, col, idx]: number[][] = [[], [], [], []];
  /** A picture between four corners: bottom left, bottom right, top right, top left. */
  const show = (p: number[][], [x, y, w, h]: Box, shade = 1, inset = 0.004) => {
    const v = pos.length / 3;
    pos.push(...p.flat());
    const [u0, u1] = [(x + w * inset) / WIDE, (x + w * (1 - inset)) / WIDE];
    const [v0, v1] = [1 - (y + h * (1 - inset)) / HIGH, 1 - (y + h * inset) / HIGH];
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    for (let i = 0; i < 4; i++) col.push(shade, shade, shade);
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  };
  const flat = [
    [0, 0],
    [0.2, 0],
    [0.2, 0.2],
    [0, 0.2],
  ];
  const signs = town.signs.map((s) => signPlace(t, s, free));
  const places = (on: ShopFront[], designs: Design[], seed: number) =>
    shopPlaces(
      t,
      { on: [0, 1], names: designs.map((d) => ['', '', d.trade]) },
      on,
      free,
      signs,
      seed,
    ).map((p) => ({ ...p, name: DESIGNS.indexOf(designs[p.name]) }));
  // On the coloured bands of a pavilion single letters would be lost, and there is a roof already.
  const boards = DESIGNS.filter((d) => d.kind === 'box' || d.kind === 'board');
  for (const { name, at, d: off, roofed } of [
    ...places(fronts, DESIGNS, DEAL).map((p) => ({ ...p, roofed: false })),
    ...places(parades, boards, 98).map((p) => ({ ...p, roofed: true })),
  ]) {
    const design = DESIGNS[name];
    const [w, h] = design.size;
    const awning = !roofed && design.awning && off > t.wallOffset + 0.4;
    const y = awning ? TOP - h / 2 : MIDDLE;
    const [l, r, y0, y1] = [-w / 2, w / 2, y - h / 2, y + h / 2];
    const rect = (out: number) => [at(l, out, y0), at(r, out, y0), at(r, out, y1), at(l, out, y1)];
    const [x, , z] = at(0, 0.6, 0);
    m.goto(x, z, true);
    if (design.kind === 'letters' || design.kind === 'plate') {
      // Cut out of a thick sheet: the same again behind it, darker.
      for (const out of [0.03, 0.045, 0.06]) show(rect(out), cell(name), 0.35);
      show(rect(0.075), cell(name));
    } else {
      const deep = design.kind === 'box' ? 0.17 : 0.07;
      const side =
        design.kind === 'box' ? 0xa9adb0 : parseInt((design.trim ?? design.bg).slice(1), 16);
      const block = (a: number[], b: number[], c: number[], d: number[]) =>
        m.face([a, b, c, d], flat, 'plaster', side);
      block(at(l, 0, y0), at(l, deep, y0), at(l, deep, y1), at(l, 0, y1));
      block(at(r, deep, y0), at(r, 0, y0), at(r, 0, y1), at(r, deep, y1));
      block(at(l, deep, y1), at(r, deep, y1), at(r, 0, y1), at(l, 0, y1));
      block(at(l, 0, y0), at(r, 0, y0), at(r, deep, y0), at(l, deep, y0));
      show(rect(deep), cell(name));
    }
    if (awning) {
      const wide = Math.max(w, 3.4) / 2;
      const n = Math.round((wide * 2) / 0.32);
      const { drop, out, edge } = AWNING;
      const [from, to] = [y0 - 0.02, y0 - 0.02 - drop];
      for (let k = 0; k < n; k++) {
        const [a, b] = [k, k + 1].map((v) => -wide + (v / n) * 2 * wide);
        const hex = design.awning![k % 2];
        m.face(
          [at(a, out, to), at(b, out, to), at(b, 0.05, from), at(a, 0.05, from)],
          flat,
          'plaster',
          hex,
        );
        // Its edge hangs down in scallops.
        m.face(
          [
            at(a, out, to),
            at(a, out, to - edge * 0.8),
            at((a + b) / 2, out, to - edge),
            at(b, out, to - edge * 0.8),
            at(b, out, to),
          ],
          [...flat, [0, 0.1]],
          'plaster',
          hex,
        );
      }
      for (const u of [-wide, wide]) {
        const p = [at(u, 0.05, from), at(u, 0.05, to), at(u, out, to)];
        m.face(u < 0 ? p : p.reverse(), flat.slice(0, 3), 'plaster', design.awning![0]);
      }
      const k = valances.indexOf(name);
      if (k >= 0) {
        const [a, b] = [-VALANCE[0] / 2, VALANCE[0] / 2];
        const [v0, v1] = [to - 0.19, to - 0.19 + VALANCE[1]];
        const o = out + 0.012;
        show([at(a, o, v0), at(b, o, v0), at(b, o, v1), at(a, o, v1)], cell(DESIGNS.length + k));
      }
    }
    const k = blades.indexOf(name);
    if (k >= 0 && !awning && off > t.wallOffset + 0.1) {
      // On a wrought-iron arm at the right end of the board.
      const u = Math.min(2.85, r + 0.4);
      const [o0, o1, v0, v1] = [0.2, 0.84, 2.56, 3.2];
      const side = (v: number, turned: boolean) => {
        const [a, b] = turned ? [o1, o0] : [o0, o1];
        return [at(v, a, v0), at(v, b, v0), at(v, b, v1), at(v, a, v1)];
      };
      for (const e of [-0.02, 0, 0.02]) show(side(u + e, false), bladeCell(k), 0.35, 0.01);
      show(side(u - 0.035, false), bladeCell(k), 1, 0.01);
      show(side(u + 0.035, true), bladeCell(k), 1, 0.01);
      const iron = (a: number[], b: number[]) => beam(m, a, b, [0.03, 0.03], 'plaster', 0x1d1f21);
      iron(at(u, 0, 3.28), at(u, 0.9, 3.28));
      for (const o of [0.34, 0.7]) iron(at(u, o, 3.28), at(u, o, 3.12));
      // A curl under it, against the wall.
      let last = at(u, 0.02, 2.86);
      for (let q = 1; q <= 5; q++) {
        const a = (q / 5) * (Math.PI / 2);
        const next = at(u, 0.02 + 0.4 * (1 - Math.cos(a)) * 0.45, 2.86 + 0.42 * Math.sin(a));
        iron(last, next);
        last = next;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const map = picture(scale);
  // (See-through at the edges of the letters, or they would crumble from afar.)
  const mesh = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({
      map,
      vertexColors: true,
      transparent: true,
      alphaTest: 0.1,
      roughness: 0.55,
    }),
  );
  mesh.name = 'shop boards';
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, textures: [map] };
}
