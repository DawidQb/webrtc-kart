import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { paint } from '../real-town/textures';

/**
 * Flat pictures stuck on to what is there: covers and drains in the road, timetables, posters,
 * and what people have sprayed on walls. All words and names on them are made up.
 */

type Ctx = CanvasRenderingContext2D;
type Draw = (c: Ctx, w: number, h: number) => void;

const SANS = 'system-ui, "Helvetica Neue", Arial, sans-serif';

const text = (c: Ctx, s: string, x: number, y: number, font: string, fill: string, wide = 1e4) => {
  c.font = font;
  c.fillStyle = fill;
  c.fillText(s, x, y, wide);
};

/** A cast-iron cover in its ring: bars across it, or a grid of knobs. */
const cover =
  (kind: 'bars' | 'knobs'): Draw =>
  (c, w) => {
    const m = w / 2;
    const disc = (r: number, fill: string) => {
      c.beginPath();
      c.arc(m, m, r * m, 0, 7);
      c.fillStyle = fill;
      c.fill();
    };
    disc(0.98, '#6d6a63');
    disc(0.9, '#26262a');
    disc(0.86, '#47474a');
    c.save();
    c.beginPath();
    c.arc(m, m, 0.8 * m, 0, 7);
    c.clip();
    c.fillStyle = '#5a5958';
    for (let i = -9; i <= 9; i++)
      for (let j = -9; j <= 9; j++) {
        const [x, y] = [m + (i * w) / 18, m + (j * w) / 18];
        if (kind === 'knobs') c.fillRect(x - w / 60, y - w / 60, w / 30, w / 30);
        else if (j % 2 && i % 6) c.fillRect(x - w / 38, y - w / 70, w / 19, w / 35);
      }
    c.restore();
    disc(0.2, '#3a3a3c');
    c.fillStyle = '#1b1b1e';
    for (const s of [-1, 1]) c.fillRect(m + s * 0.55 * m - w / 40, m - w / 60, w / 20, w / 30);
  };

const drain: Draw = (c, w, h) => {
  c.fillStyle = '#67645e';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#4b4a4a';
  c.fillRect(w * 0.05, h * 0.07, w * 0.9, h * 0.86);
  c.fillStyle = '#0d0d0e';
  for (let i = 0; i < 9; i++) {
    c.fillRect(w * (0.1 + i * 0.09), h * 0.14, w * 0.05, h * 0.32);
    c.fillRect(w * (0.1 + i * 0.09), h * 0.54, w * 0.05, h * 0.32);
  }
};

const timetable: Draw = (c, w, h) => {
  const rnd = mulberry32(24);
  c.fillStyle = '#f7f7f3';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#c4161c';
  c.fillRect(0, 0, w, h * 0.12);
  c.textAlign = 'left';
  text(c, 'ROZKŁAD JAZDY', w * 0.05, h * 0.085, `700 ${h * 0.065}px ${SANS}`, '#fff', w * 0.9);
  for (let col = 0; col < 2; col++)
    for (let row = 0; row < 19; row++) {
      const [x, y] = [w * (0.05 + col * 0.48), h * (0.18 + row * 0.042)];
      c.fillStyle = row % 2 ? '#ffffff' : '#e3e6ea';
      c.fillRect(x, y - h * 0.028, w * 0.44, h * 0.04);
      const font = `700 ${h * 0.032}px ${SANS}`;
      text(c, String(row + 4), x + w * 0.01, y, font, '#15181c');
      const times = Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => Math.floor(rnd() * 60))
        .sort((a, b) => a - b)
        .map((v) => String(v).padStart(2, '0'))
        .join('  ');
      text(c, times, x + w * 0.09, y, `400 ${h * 0.03}px ${SANS}`, '#2a2e33', w * 0.34);
    }
};

/** D-15, a bus stop: a black bus on white on blue. */
const stopSign: Draw = (c, w, h) => {
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.roundRect(0, 0, w, h, w * 0.08);
  c.fill();
  c.fillStyle = '#1550a0';
  c.beginPath();
  c.roundRect(w * 0.03, w * 0.03, w * 0.94, h - w * 0.06, w * 0.06);
  c.fill();
  c.fillStyle = '#ffffff';
  c.fillRect(w * 0.17, h * 0.17, w * 0.66, h * 0.66);
  c.fillStyle = '#17191c';
  c.beginPath();
  c.roundRect(w * 0.22, h * 0.34, w * 0.56, h * 0.29, w * 0.04);
  c.fill();
  for (const x of [0.34, 0.66]) {
    c.beginPath();
    c.arc(w * x, h * 0.64, w * 0.065, 0, 7);
    c.fill();
  }
  c.fillStyle = '#ffffff';
  for (let k = 0; k < 4; k++) c.fillRect(w * (0.26 + k * 0.125), h * 0.39, w * 0.095, h * 0.1);
};

interface Sheet {
  bg: string;
  fg: string;
  hue: string;
  big: string;
  lines: string[];
  look: 'sun' | 'rings' | 'note' | 'bars' | 'hills';
}

const SHEETS: Sheet[] = [
  {
    bg: '#f3c417',
    fg: '#1c2f5c',
    hue: '#e2572b',
    big: 'LATO W MIEŚCIE',
    lines: ['muzyka · taniec · zabawa', 'soboty, godz. 18', 'wstęp wolny'],
    look: 'sun',
  },
  {
    bg: '#1b2440',
    fg: '#f4ead2',
    hue: '#c23a5e',
    big: 'NOC JAZZU',
    lines: ['cztery zespoły, jedna noc', '12 lipca, godz. 20', 'bilety przy wejściu'],
    look: 'note',
  },
  {
    bg: '#efe7d6',
    fg: '#5b1f24',
    hue: '#3d7a57',
    big: 'JARMARK',
    lines: ['sery · miody · ceramika', 'co niedzielę na Rynku'],
    look: 'hills',
  },
  {
    bg: '#0f6e6e',
    fg: '#ffffff',
    hue: '#f2a73c',
    big: 'BIEGNIJ Z NAMI',
    lines: ['10 km ulicami miasta', 'zapisy do końca maja'],
    look: 'rings',
  },
  {
    bg: '#d8dfe6',
    fg: '#20262d',
    hue: '#7a4fa3',
    big: 'KINO LETNIE',
    lines: ['pod gołym niebem', 'piątki po zmroku', 'zabierz koc'],
    look: 'bars',
  },
  {
    bg: '#b8262d',
    fg: '#fff3dc',
    hue: '#ffcc3a',
    big: 'DERBY',
    lines: ['wszyscy na stadion', 'żółto-czerwona sobota'],
    look: 'rings',
  },
];

const sheet =
  ({ bg, fg, hue, big, lines, look }: Sheet, torn = false): Draw =>
  (c, w, h) => {
    c.save();
    if (torn) {
      // Its edges are frayed, and a corner has come off.
      const rnd = mulberry32(big.length * 7);
      c.beginPath();
      const p = (x: number, y: number) =>
        c.lineTo(x * w + (rnd() - 0.5) * w * 0.035, y * h + (rnd() - 0.5) * h * 0.025);
      for (let k = 0; k < 9; k++) p(0.03 + k * 0.08, 0.02);
      for (let k = 0; k < 5; k++) p(0.75 + k * 0.05, 0.05 + k * 0.05);
      for (let k = 3; k < 11; k++) p(0.97, k * 0.09);
      for (let k = 11; k >= 0; k--) p(0.03 + k * 0.085, 0.98);
      for (let k = 10; k >= 0; k--) p(0.03, 0.02 + k * 0.095);
      c.closePath();
      c.clip();
    }
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.fillStyle = hue;
    c.strokeStyle = hue;
    c.lineWidth = w * 0.035;
    const [x, y] = [w / 2, h * 0.34];
    if (look === 'sun') {
      c.beginPath();
      c.arc(x, y, w * 0.2, 0, 7);
      c.fill();
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2;
        c.beginPath();
        c.moveTo(x + Math.cos(a) * w * 0.26, y + Math.sin(a) * w * 0.26);
        c.lineTo(x + Math.cos(a) * w * 0.38, y + Math.sin(a) * w * 0.38);
        c.stroke();
      }
    } else if (look === 'rings')
      for (const r of [0.12, 0.21, 0.3, 0.39]) {
        c.beginPath();
        c.arc(x, y, w * r, 0.4 + r * 9, 5.4 + r * 9);
        c.stroke();
      }
    else if (look === 'note') {
      for (const [dx, dy] of [
        [-0.2, 0.1],
        [0.13, 0.03],
      ]) {
        c.beginPath();
        c.ellipse(x + dx * w, y + dy * h, w * 0.1, w * 0.075, -0.4, 0, 7);
        c.fill();
        c.fillRect(x + (dx + 0.07) * w, y + (dy - 0.2) * h, w * 0.03, h * 0.2);
      }
      c.fillRect(x - w * 0.13, y - h * 0.13, w * 0.36, h * 0.035);
    } else if (look === 'bars')
      for (let k = 0; k < 7; k++) {
        c.globalAlpha = 0.35 + k * 0.09;
        c.beginPath();
        c.moveTo(w * 0.08, h * 0.16);
        c.lineTo(w * 0.95, h * (0.18 + k * 0.05));
        c.lineTo(w * 0.95, h * (0.21 + k * 0.05));
        c.fill();
      }
    else
      for (const [dx, r] of [
        [-0.25, 0.3],
        [0.28, 0.34],
        [0, 0.24],
      ]) {
        c.beginPath();
        c.arc(x + dx * w, h * 0.5, w * r, Math.PI, 0);
        c.fill();
        c.fillStyle = fg;
        c.globalAlpha = 0.6;
      }
    c.globalAlpha = 1;
    c.textAlign = 'center';
    const size = Math.min(h * 0.12, (w * 1.45) / big.length);
    text(c, big, w / 2, h * 0.66, `900 ${size}px ${SANS}`, fg, w * 0.9);
    lines.forEach((l, k) =>
      text(c, l, w / 2, h * (0.76 + k * 0.075), `500 ${h * 0.045}px ${SANS}`, fg, w * 0.86),
    );
    c.restore();
  };

/** Letters somebody has sprayed: an outline round fat, leaning ones. */
const piece =
  (word: string, fill: [string, string], line: string): Draw =>
  (c, w, h) => {
    const rnd = mulberry32(word.length * 131 + word.charCodeAt(0));
    c.lineJoin = 'round';
    c.textAlign = 'center';
    // A cloud of paint behind them.
    c.fillStyle = '#e9e7e0';
    for (let k = 0; k < 16; k++) {
      c.beginPath();
      const a = (k / 16) * Math.PI * 2;
      c.ellipse(
        w / 2 + Math.cos(a) * w * 0.36,
        h / 2 + Math.sin(a) * h * 0.2,
        w * 0.12,
        h * 0.24,
        0,
        0,
        7,
      );
      c.fill();
    }
    const size = h * 0.7;
    c.font = `900 ${size}px ${SANS}`;
    const step = Math.min(size * 0.62, (w * 0.82) / word.length);
    const mix = c.createLinearGradient(0, h * 0.2, 0, h * 0.85);
    mix.addColorStop(0, fill[0]);
    mix.addColorStop(1, fill[1]);
    const letters = [...word].map((s, k) => ({
      s,
      x: w / 2 + (k - (word.length - 1) / 2) * step,
      y: h * 0.76 + (rnd() - 0.5) * h * 0.1,
      a: (rnd() - 0.5) * 0.36,
    }));
    const each = (draw: (s: string) => void) => {
      for (const { s, x, y, a } of letters) {
        c.save();
        c.translate(x, y);
        c.rotate(a);
        c.scale(1.15, 1);
        draw(s);
        c.restore();
      }
    };
    c.strokeStyle = line;
    c.lineWidth = h * 0.13;
    each((s) => c.strokeText(s, h * 0.03, h * 0.03));
    c.fillStyle = mix;
    c.lineWidth = h * 0.025;
    c.strokeStyle = '#ffffff';
    each((s) => {
      c.strokeText(s, 0, 0);
      c.fillText(s, 0, 0);
    });
  };

/** One quick line from a can, that has run here and there. */
const tag =
  (seed: number, colour: string): Draw =>
  (c, w, h) => {
    const rnd = mulberry32(seed);
    c.strokeStyle = c.fillStyle = colour;
    c.lineCap = c.lineJoin = 'round';
    c.lineWidth = h * 0.055;
    const n = 5 + Math.floor(rnd() * 3);
    c.beginPath();
    let [x, y] = [w * 0.1, h * (0.4 + rnd() * 0.2)];
    c.moveTo(x, y);
    for (let k = 0; k < n; k++) {
      const nx = w * (0.1 + (0.72 * (k + 1)) / n);
      const ny = h * (k % 2 ? 0.25 + rnd() * 0.12 : 0.58 + rnd() * 0.12);
      c.bezierCurveTo(x + w * 0.09, y - h * 0.32, nx - w * 0.13 * rnd(), ny + h * 0.3, nx, ny);
      [x, y] = [nx, ny];
    }
    c.stroke();
    c.lineWidth = h * 0.03;
    c.beginPath();
    c.moveTo(w * 0.12, h * 0.84);
    c.quadraticCurveTo(w * 0.5, h * 0.7, w * 0.9, h * 0.78);
    c.stroke();
    for (let k = 0; k < 4; k++) {
      const u = w * (0.15 + rnd() * 0.65);
      c.globalAlpha = 0.7;
      c.fillRect(u, h * 0.6, h * 0.018, h * (0.12 + rnd() * 0.25));
    }
    c.globalAlpha = 1;
  };

const meter: Draw = (c, w, h) => {
  c.fillStyle = '#1550a0';
  c.fillRect(0, 0, w, h * 0.42);
  c.textAlign = 'center';
  text(c, 'P', w / 2, h * 0.36, `800 ${h * 0.38}px ${SANS}`, '#ffffff');
  c.fillStyle = '#20262a';
  c.fillRect(w * 0.14, h * 0.48, w * 0.72, h * 0.17);
  c.fillStyle = '#9fb39a';
  c.fillRect(w * 0.18, h * 0.5, w * 0.64, h * 0.13);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      c.fillStyle = i === 3 && j === 2 ? '#3f9a4c' : '#c7ccce';
      c.fillRect(w * (0.18 + j * 0.23), h * (0.7 + i * 0.066), w * 0.17, h * 0.045);
    }
};

const parcels =
  (bg: string, fg: string, words: string): Draw =>
  (c, w, h) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.textAlign = 'center';
    text(c, words, w / 2, h * 0.72, `900 ${h * 0.62}px ${SANS}`, fg, w * 0.92);
  };

const screen: Draw = (c, w, h) => {
  c.fillStyle = '#15181b';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#d9e6ee';
  c.fillRect(w * 0.1, h * 0.08, w * 0.8, h * 0.34);
  c.textAlign = 'center';
  text(c, 'Odbierz', w / 2, h * 0.22, `700 ${h * 0.085}px ${SANS}`, '#23404f', w * 0.7);
  text(c, 'Nadaj', w / 2, h * 0.35, `700 ${h * 0.085}px ${SANS}`, '#23404f', w * 0.7);
  c.fillStyle = '#3b4146';
  c.fillRect(w * 0.2, h * 0.5, w * 0.6, h * 0.1);
  c.fillRect(w * 0.3, h * 0.68, w * 0.4, h * 0.16);
};

const menu: Draw = (c, w, h) => {
  c.fillStyle = '#7a5a3c';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#22282a';
  c.fillRect(w * 0.06, h * 0.04, w * 0.88, h * 0.92);
  c.textAlign = 'center';
  const chalk = 'italic 600';
  text(
    c,
    'Dziś polecamy',
    w / 2,
    h * 0.16,
    `${chalk} ${h * 0.085}px Georgia, serif`,
    '#f2d98a',
    w * 0.8,
  );
  c.textAlign = 'left';
  [
    ['kawa', '12 zł'],
    ['sernik', '16 zł'],
    ['szarlotka', '15 zł'],
    ['lemoniada', '14 zł'],
    ['zupa dnia', '17 zł'],
  ].forEach(([a, b], k) => {
    const y = h * (0.32 + k * 0.13);
    text(c, a, w * 0.14, y, `${chalk} ${h * 0.07}px Georgia, serif`, '#f1efe8', w * 0.42);
    text(c, b, w * 0.62, y, `${chalk} ${h * 0.07}px Georgia, serif`, '#f1efe8', w * 0.3);
  });
};

/** Hopscotch in chalk. */
const hopscotch: Draw = (c, w, h) => {
  const rnd = mulberry32(5);
  c.strokeStyle = 'rgba(245,240,235,0.8)';
  c.lineWidth = w * 0.03;
  c.textAlign = 'center';
  const box = (x: number, y: number, s: string) => {
    c.beginPath();
    const k = () => (rnd() - 0.5) * w * 0.03;
    c.moveTo(x + k(), y + k());
    c.lineTo(x + w * 0.42 + k(), y + k());
    c.lineTo(x + w * 0.42 + k(), y + h * 0.13 + k());
    c.lineTo(x + k(), y + h * 0.13 + k());
    c.closePath();
    c.stroke();
    text(c, s, x + w * 0.21, y + h * 0.1, `600 ${h * 0.08}px cursive`, 'rgba(240,190,200,0.85)');
  };
  [
    [0.29, '1'],
    [0.29, '2'],
    [0.29, '3'],
    [0.06, '4', '5'],
    [0.29, '6'],
    [0.06, '7', '8'],
  ].forEach(([x, a, b], k) => {
    const y = h * (0.84 - k * 0.145);
    box(Number(x) * w, y, String(a));
    if (b) box((Number(x) + 0.44) * w, y, String(b));
  });
};

const [YELLOW, RED] = ['#f4c21f', '#c8202f'];
/** Pictures: width and height in pixels, and how each is painted. */
const PICTURES = {
  cover: [192, 192, cover('bars')],
  knobs: [192, 192, cover('knobs')],
  drain: [160, 112, drain],
  timetable: [256, 384, timetable],
  stop: [128, 128, stopSign],
  meter: [96, 160, meter],
  screen: [96, 192, screen],
  menu: [160, 256, menu],
  hopscotch: [160, 512, hopscotch],
  yellowParcels: [512, 80, parcels('#f7c500', '#17191c', 'PACZKI · 24 h · 7 dni')],
  redParcels: [512, 80, parcels('#cf2030', '#ffffff', 'PACZKOWNIA · 24 h')],
  piece0: [512, 256, piece('KLC', ['#6fd0e8', '#2459a8'], '#14161c')],
  piece1: [512, 256, piece('MIRO', ['#f6e04a', '#e0602a'], '#241a30')],
  piece2: [512, 256, piece('LATO', ['#a8e06a', '#1f8a5a'], '#16241c')],
  piece3: [640, 224, piece('KIELCE', [YELLOW, RED], '#1a1213')],
  piece4: [512, 256, piece('ZEFIR', ['#e8a0dc', '#6b3fb0'], '#1b1630')],
  tag0: [320, 160, tag(3, '#17181c')],
  tag1: [320, 160, tag(14, '#1f3f9a')],
  tag2: [320, 160, tag(29, '#8a1c24')],
  tag3: [320, 160, tag(41, '#d9dbdc')],
  tag4: [320, 160, tag(58, '#17181c')],
  ...Object.fromEntries(SHEETS.map((s, k) => [`sheet${k}`, [256, 384, sheet(s)]])),
  ...Object.fromEntries(SHEETS.map((s, k) => [`torn${k}`, [160, 224, sheet(s, true)]])),
} as unknown as Record<string, [w: number, h: number, draw: Draw]>;

export type Decal =
  | 'cover'
  | 'knobs'
  | 'drain'
  | 'timetable'
  | 'stop'
  | 'meter'
  | 'screen'
  | 'menu'
  | 'hopscotch'
  | 'yellowParcels'
  | 'redParcels'
  | `${'piece' | 'tag' | 'sheet' | 'torn'}${number}`;
export const PIECES = 5;
export const TAGS = 5;
export const POSTERS = SHEETS.length;

export const SIZE = 2048;
/** Where each one is on the common picture, the tallest first, in rows. */
export const PLACES = (() => {
  const at = new Map<string, [x: number, y: number, w: number, h: number]>();
  let [x, y, row] = [0, 0, 0];
  const all = Object.entries(PICTURES).sort((a, b) => b[1][1] - a[1][1]);
  for (const [name, [w, h]] of all) {
    if (x + w + 8 > SIZE) [x, y, row] = [0, y + row + 8, 0];
    at.set(name, [x + 4, y + 4, w, h]);
    x += w + 8;
    row = Math.max(row, h);
  }
  return at;
})();

export class Decals {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];

  /** Four corners: bottom left, bottom right, top right, top left. */
  put(name: Decal, p: number[][]): void {
    const [x, y, w, h] = PLACES.get(name)!;
    const v = this.pos.length / 3;
    this.pos.push(...p.flat());
    const [u0, u1] = [x / SIZE, (x + w) / SIZE];
    const [v0, v1] = [1 - (y + h) / SIZE, 1 - y / SIZE];
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }

  /** The same bent along a line of feet from left to right, `high` metres up from each. */
  wrap(name: Decal, feet: number[][], high: number): void {
    const [x, y, w, h] = PLACES.get(name)!;
    const v = this.pos.length / 3;
    feet.forEach(([px, py, pz], i) => {
      const u = (x + (w * i) / (feet.length - 1)) / SIZE;
      this.pos.push(px, py, pz, px, py + high, pz);
      this.uv.push(u, 1 - (y + h) / SIZE, u, 1 - y / SIZE);
      if (!i) return;
      const a = v + (i - 1) * 2;
      this.idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
    });
  }

  get count(): number {
    return this.idx.length / 6;
  }

  build(scale = 1): { mesh: THREE.Mesh; texture: THREE.Texture } {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    const map = paint(
      SIZE,
      SIZE,
      (c) => {
        c.clearRect(0, 0, SIZE, SIZE);
        for (const [name, [w, h, draw]] of Object.entries(PICTURES)) {
          const [x, y] = PLACES.get(name)!;
          c.save();
          c.translate(x, y);
          c.beginPath();
          c.rect(0, 0, w, h);
          c.clip();
          draw(c, w, h);
          c.restore();
        }
      },
      { repeat: false, scale },
    );
    const mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        map,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        roughness: 0.75,
      }),
    );
    mesh.name = 'decals';
    mesh.receiveShadow = true;
    return { mesh, texture: map };
  }
}
