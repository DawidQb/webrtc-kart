import * as THREE from 'three';
import { drop, empty } from '../../util/memory';
import { mulberry32 } from '../../util/rng';

/**
 * All surface textures, drawn in code: plaster, windows, roof tiles, asphalt, setts, fences,
 * leaves. Without a 2D canvas (unit tests) they are plain one-pixel textures.
 */
type Ctx = CanvasRenderingContext2D;

export function canvas(
  w: number,
  h: number,
): { el: HTMLCanvasElement; c: CanvasRenderingContext2D } | null {
  // jsdom has a document but no canvas (and logs an error when asked for one).
  if (typeof document === 'undefined' || /jsdom/i.test(globalThis.navigator?.userAgent ?? ''))
    return null;
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const c = el.getContext('2d', { willReadFrequently: true });
  return c ? { el, c } : null;
}

const blank = (hex = 0xffffff) => {
  const c = new THREE.Color(hex);
  const t = new THREE.DataTexture(new Uint8Array([c.r * 255, c.g * 255, c.b * 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};

/** A repeating (or clamped) colour texture painted by `draw`. */
export function paint(
  w: number,
  h: number,
  draw: (c: Ctx, w: number, h: number) => void,
  /** `scale`: draw it that much smaller (what sets single pixels takes no notice). */
  opts: { repeat?: boolean; fallback?: number; mips?: boolean; scale?: number } = {},
): THREE.Texture {
  const { scale = 1 } = opts;
  const cv = canvas(w * scale, h * scale);
  if (!cv) return blank(opts.fallback);
  if (scale !== 1) cv.c.scale(scale, scale);
  draw(cv.c, w, h);
  const t = new THREE.CanvasTexture(cv.el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = opts.repeat === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = opts.mips !== false;
  if (opts.mips === false) t.minFilter = THREE.LinearFilter;
  return t;
}

export const grey = (v: number, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;

/** Fine per-pixel grain: every pixel's brightness changes by up to ±amp. */
export function grain(c: Ctx, w: number, h: number, amp: number, seed = 1): void {
  const rnd = mulberry32(seed);
  const img = c.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = (rnd() - 0.5) * 2 * amp;
    d[i] += v;
    d[i + 1] += v;
    d[i + 2] += v;
  }
  c.putImageData(img, 0, 0);
}

/** Soft blotches that wrap round the edges, so the texture still tiles. */
export function blotches(
  c: Ctx,
  w: number,
  h: number,
  n: number,
  r: [number, number],
  style: (rnd: () => number) => string,
  seed = 2,
): void {
  const rnd = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const rad = r[0] + rnd() * (r[1] - r[0]);
    const s = style(rnd);
    for (const ox of [-w, 0, w])
      for (const oy of [-h, 0, h]) {
        if (x + ox + rad < 0 || x + ox - rad > w || y + oy + rad < 0 || y + oy - rad > h) continue;
        const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        g.addColorStop(0, s);
        g.addColorStop(1, s.replace(/[\d.]+\)$/, '0)'));
        c.fillStyle = g;
        c.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
  }
}

// --- building surfaces -----------------------------------------------------------------------

/** The layers of the building texture array. */
export const LAYER = {
  plaster: 0,
  house: 1,
  tenement: 2,
  tenementArch: 3,
  shop: 4,
  block: 5,
  blockPlain: 6,
  industrial: 7,
  retail: 8,
  wood: 9,
  tiles: 10,
  sheet: 11,
  bitumen: 12,
  stone: 13,
  public: 14,
  concrete: 15,
  perforated: 16,
  curtain: 17,
  glazing: 18,
  stucco: 19,
  rustic: 20,
  brick: 21,
  brickWindows: 22,
} as const;

const SIZE = 512;

/**
 * One layer: a colour canvas and a mask canvas. Mask: white = takes the building's own colour,
 * mid grey = keeps its own colour (frames, doors, signs), black = glass.
 */
class Layer {
  constructor(
    readonly c: Ctx,
    readonly m: Ctx,
    readonly rnd: () => number,
  ) {}
  rect(x: number, y: number, w: number, h: number, colour: string, mask: 'tint' | 'own' | 'glass') {
    this.c.fillStyle = colour;
    this.c.fillRect(x, y, w, h);
    this.m.fillStyle = mask === 'tint' ? '#fff' : mask === 'own' ? '#808080' : '#000';
    this.m.fillRect(x, y, w, h);
  }

  /** A shadow or stain over whatever is there (the mask stays). */
  shade(x: number, y: number, w: number, h: number, a: number) {
    this.c.fillStyle = a > 0 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${-a})`;
    this.c.fillRect(x, y, w, h);
  }

  dot(x: number, y: number, r: number, colour: string) {
    for (const [c, fill] of [
      [this.c, colour],
      [this.m, '#808080'],
    ] as const) {
      c.fillStyle = fill;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  }

  plaster(v = 232, amp = 7) {
    this.rect(0, 0, SIZE, SIZE, grey(v), 'tint');
    blotches(this.c, SIZE, SIZE, 40, [30, 110], (r) => grey(r() < 0.5 ? 150 : 255, 0.09), 5);
    // Rain streaks.
    for (let i = 0; i < 60; i++) {
      const h = 40 + this.rnd() * 160;
      this.shade(this.rnd() * SIZE, this.rnd() * SIZE, 1 + this.rnd() * 3, h, 0.025);
    }
    grain(this.c, SIZE, SIZE, amp, 9);
  }

  /** Glass with curtains, blinds or a dark room behind, in a white (or given) frame. */
  window(
    x: number,
    y: number,
    w: number,
    h: number,
    o: { frame?: string; panes?: number; bar?: boolean; sill?: boolean; blind?: boolean } = {},
  ) {
    const { frame = '#f1f1ec', panes = 2, bar = false, sill = true, blind = true } = o;
    const f = Math.max(3, w * 0.055);
    this.shade(x - 3, y - 4, w + 6, h + 6, 0.22); // the reveal
    this.rect(x, y, w, h, frame, 'own');
    const pw = (w - f * (panes + 1)) / panes;
    const roll = this.rnd();
    const curtain = this.rnd();
    for (let i = 0; i < panes; i++) {
      const px = x + f + i * (pw + f);
      const g = this.c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, '#55626d');
      g.addColorStop(1, '#262e36');
      this.rect(px, y + f, pw, h - 2 * f, '#232a31', 'glass');
      this.c.fillStyle = g;
      this.c.fillRect(px, y + f, pw, h - 2 * f);
      if (curtain < 0.55) {
        // Net curtains, gathered in folds.
        const cw = curtain < 0.3 ? pw : pw * 0.45;
        const cx = i % 2 && curtain >= 0.3 ? px + pw - cw : px;
        for (let k = 0; k < cw; k += 4) {
          this.c.fillStyle = `rgba(226,226,218,${0.34 + 0.2 * Math.sin(k * 1.3)})`;
          this.c.fillRect(cx + k, y + f, 3, (h - 2 * f) * (curtain < 0.15 ? 0.6 : 1));
        }
      }
    }
    if (bar) this.rect(x, y + h * 0.3, w, f * 0.9, frame, 'own');
    if (blind && roll < 0.16) {
      const bh = h * (0.25 + this.rnd() * 0.6);
      this.rect(x + 1, y, w - 2, bh, '#c9c5ba', 'own');
      for (let k = 0; k < bh; k += 5) this.shade(x + 1, y + k, w - 2, 1.4, 0.18);
    }
    if (sill) {
      this.rect(x - 5, y + h, w + 10, 5, '#b9b6ae', 'own');
      this.shade(x - 5, y + h + 5, w + 10, 5, 0.2);
    }
  }
}

/**
 * A pane of shop glass with the shop behind it: a lit ceiling, shelves of goods along the back
 * wall and something on show in front.
 */
function display(l: Layer, x: number, y: number, w: number, h: number) {
  l.rect(x, y, w, h, '#4a443c', 'glass');
  const { c, rnd } = l;
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  const back = c.createLinearGradient(0, y, 0, y + h);
  const warm = rnd() < 0.6;
  back.addColorStop(0, warm ? '#a08c68' : '#8f9698');
  back.addColorStop(0.45, warm ? '#6e6250' : '#666d70');
  back.addColorStop(1, '#2b2a29');
  c.fillStyle = back;
  c.fillRect(x, y, w, h);
  for (let k = x + 10; k < x + w; k += 34) {
    c.fillStyle = 'rgba(255,240,205,0.75)';
    c.fillRect(k, y + 5, 16, 3);
  }
  const goods = ['#8f5a4a', '#b79a62', '#5d7384', '#c9bfa8', '#6f8160', '#a87f8d', '#3f4850'];
  for (let row = 1; row < 4; row++) {
    const sy = y + h * (0.16 + row * 0.17);
    for (let k = x + 3; k < x + w - 4;) {
      const g = 4 + rnd() * 9;
      const tall = h * (0.05 + rnd() * 0.07);
      c.globalAlpha = 0.75;
      c.fillStyle = goods[Math.floor(rnd() * goods.length)];
      if (rnd() < 0.8) c.fillRect(k, sy - tall, g, tall);
      k += g + 2;
    }
    c.globalAlpha = 1;
    c.fillStyle = 'rgba(30,26,22,0.6)';
    c.fillRect(x, sy, w, 3);
  }
  // On show: a stand with a few bigger things.
  c.fillStyle = '#8d8474';
  c.fillRect(x, y + h * 0.9, w, h * 0.1);
  for (let k = x + 8 + rnd() * 12; k < x + w - 14; k += 18 + rnd() * 20) {
    const [a, b] = [9 + rnd() * 9, h * (0.12 + rnd() * 0.24)];
    c.fillStyle = goods[Math.floor(rnd() * goods.length)];
    c.beginPath();
    c.roundRect(k, y + h * 0.9 - b, a, b, 4);
    c.fill();
  }
  // The street's light lies over it all.
  const sheen = c.createLinearGradient(x, y, x + w, y + h);
  sheen.addColorStop(0, 'rgba(205,220,232,0.3)');
  sheen.addColorStop(0.5, 'rgba(120,140,155,0.1)');
  sheen.addColorStop(1, 'rgba(20,26,32,0.3)');
  c.fillStyle = sheen;
  c.fillRect(x, y, w, h);
  c.restore();
}

/** A raised surround (white, as on the old town houses). */
function surround(l: Layer, x: number, y: number, w: number, h: number, t: number) {
  l.shade(x - t - 1, y - t, w + 2 * t + 5, h + t + 5, 0.16);
  l.rect(x - t, y - t, w + 2 * t, h + 2 * t, '#efece3', 'own');
}

/** A wall of bricks in running bond, each a little different. */
function bricks(l: Layer) {
  l.rect(0, 0, SIZE, SIZE, grey(188), 'tint');
  const [w, h] = [32, SIZE / 48];
  for (let row = 0; row < 48; row++)
    for (let k = 0; k < SIZE / w; k++) {
      const x = k * w + (row % 2 ? w / 2 : 0);
      l.shade(x + 1.5, row * h + 1.5, w - 3, h - 3, (l.rnd() - 0.6) * 0.34);
    }
  grain(l.c, SIZE, SIZE, 7, 23);
}

const PAINTERS: Record<keyof typeof LAYER, (l: Layer) => void> = {
  plaster: (l) => l.plaster(),
  // Family houses: 3 bays × 2 floors, PVC windows, here and there a balcony door.
  house: (l) => {
    l.plaster();
    for (const row of [0, 1])
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        const y = row * 256;
        const door = row === 1 && col === 1;
        if (door) l.window(cx - 40, y + 60, 80, 170, { sill: false, blind: false });
        else {
          const w = col === 2 ? 66 : 84;
          l.window(cx - w / 2, y + 70, w, 108, { panes: col === 2 ? 1 : 2 });
        }
      }
  },
  tenement: (l) => {
    l.plaster(236, 6);
    for (const row of [0, 1]) {
      const y = row * 256;
      // A string course between the floors.
      l.rect(0, y + 238, SIZE, 12, '#ece8de', 'own');
      l.shade(0, y + 250, SIZE, 6, 0.24);
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        surround(l, cx - 33, y + 58, 66, 140, 11);
        l.rect(cx - 52, y + 36, 104, 9, '#f1eee5', 'own'); // a cornice over the window
        l.shade(cx - 52, y + 45, 104, 5, 0.26);
        l.window(cx - 33, y + 58, 66, 140, { bar: true, blind: false });
      }
    }
  },
  tenementArch: (l) => {
    l.plaster(236, 6);
    for (const row of [0, 1]) {
      const y = row * 256;
      l.rect(0, y + 236, SIZE, 14, '#ece8de', 'own');
      l.shade(0, y + 250, SIZE, 6, 0.24);
      // Rusticated bands.
      for (let k = 0; k < 236; k += 34) l.shade(0, y + k, SIZE, 2, 0.1);
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        surround(l, cx - 34, y + 66, 68, 134, 9);
        for (const c of [l.c, l.m]) {
          c.fillStyle = c === l.c ? '#efece3' : '#808080';
          c.beginPath();
          c.moveTo(cx - 52, y + 50);
          c.lineTo(cx, y + 20);
          c.lineTo(cx + 52, y + 50);
          c.fill();
        }
        l.shade(cx - 50, y + 50, 100, 5, 0.25);
        l.window(cx - 34, y + 66, 68, 134, { bar: true, blind: false });
      }
    }
  },
  // Shop fronts: display windows and doors under a fascia for the board (3 bays × 1 floor,
  // two versions).
  shop: (l) => {
    l.plaster(222, 8);
    const frames = ['#3f4447', '#5a4632', '#2f4238', '#e4e0d6', '#46362b', '#39424c'];
    for (const row of [0, 1]) {
      const y = row * 256;
      l.rect(0, y + 230, SIZE, 26, '#8b867c', 'own'); // plinth
      for (const col of [0, 1, 2]) {
        const x = col * (SIZE / 3) + 10;
        const w = SIZE / 3 - 20;
        const frame = frames[row * 3 + col];
        l.rect(x, y + 8, w, 48, '#d9d3c4', 'own');
        l.shade(x, y + 8, w, 3, -0.4);
        l.shade(x, y + 56, w, 6, 0.32);
        l.rect(x, y + 62, w, 176, frame, 'own');
        const door = (col + row) % 3 === 1;
        if (door) {
          display(l, x + 7, y + 68, 60, 26);
          l.rect(x + 7, y + 98, 60, 140, frame, 'own');
          l.shade(x + 7, y + 98, 60, 140, 0.18);
          display(l, x + 14, y + 104, 46, 92);
          l.rect(x + 56, y + 158, 4, 22, '#c9c2ae', 'own');
          display(l, x + 73, y + 68, w - 80, 128);
          l.shade(x + 73, y + 202, w - 80, 28, 0.14);
        } else {
          const half = (w - 21) / 2;
          for (const k of [0, 1]) display(l, x + 7 + k * (half + 7), y + 68, half, 136);
          l.shade(x + 7, y + 210, w - 14, 22, 0.14);
        }
      }
    }
  },
  // Prefabricated blocks after insulation: smooth pastel walls, balconies in a colour band.
  block: (l) => {
    l.plaster(238, 4);
    for (const row of [0, 1]) {
      const y = row * 256;
      l.shade(0, y + 254, SIZE, 2, 0.08);
      l.window(24, y + 70, 118, 112, { panes: 2 });
      l.window(386, y + 70, 102, 112, { panes: 2 });
      // The loggia: deep shade, a door and a window behind the railing.
      l.rect(180, y + 34, 170, 206, '#8f8a80', 'own');
      l.shade(180, y + 34, 170, 60, 0.35);
      l.window(196, y + 74, 62, 150, { panes: 1, sill: false, blind: false });
      l.window(272, y + 74, 66, 96, { panes: 1, blind: false });
      l.rect(174, y + 160, 182, 80, ['#c98f5a', '#7f9a86'][row], 'own');
      for (let k = 176; k < 354; k += 12) l.shade(k, y + 160, 1.5, 80, 0.12);
      l.rect(172, y + 155, 186, 6, '#dcdad4', 'own');
    }
  },
  blockPlain: (l) => {
    l.plaster(238, 4);
    for (const row of [0, 1])
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        const w = col === 1 ? 62 : 104;
        l.window(cx - w / 2, row * 256 + 72, w, 108, { panes: col === 1 ? 1 : 2 });
      }
  },
  industrial: (l) => {
    l.rect(0, 0, SIZE, SIZE, grey(226), 'tint');
    for (let x = 0; x < SIZE; x += 16) {
      l.shade(x, 0, 6, SIZE, 0.09);
      l.shade(x + 8, 0, 3, SIZE, -0.18);
    }
    l.rect(0, 60, SIZE, 62, '#d9dcdd', 'own');
    for (let x = 4; x < SIZE; x += 64) {
      l.rect(x, 65, 57, 52, '#46535e', 'glass');
      l.shade(x, 65, 57, 14, -0.14);
      l.shade(x, 95, 57, 22, 0.16);
      if (l.rnd() < 0.4) l.shade(x, 65, 57, 14 + l.rnd() * 24, -0.3); // a blind
      l.rect(x + 27, 65, 3, 52, '#c9cdce', 'own');
    }
    l.shade(0, 122, SIZE, 6, 0.2);
    // Loading doors.
    l.rect(300, 330, 130, 182, '#9aa3a8', 'own');
    for (let k = 334; k < 512; k += 16) l.shade(300, k, 130, 2, 0.2);
    l.rect(60, 390, 56, 122, '#6d7579', 'own');
    grain(l.c, SIZE, SIZE, 5, 11);
  },
  retail: (l) => {
    l.rect(0, 0, SIZE, SIZE, grey(228), 'tint');
    for (let y = 0; y < SIZE; y += 64) l.shade(0, y, SIZE, 2, 0.16);
    for (let x = 0; x < SIZE; x += 128) l.shade(x, 0, 2, SIZE, 0.16);
    l.rect(24, 250, 464, 230, '#4d5357', 'own');
    for (let k = 0; k < 5; k++) {
      const x = 30 + k * 91;
      if (k === 2) {
        // The doors, with a push bar.
        display(l, x, 256, 85, 44);
        for (const u of [0, 44]) display(l, x + u, 306, 41, 168);
        l.rect(x + 30, 396, 25, 5, '#c9cdce', 'own');
      } else {
        display(l, x, 256, 85, 44);
        display(l, x, 306, 85, 168);
      }
    }
    l.rect(0, 210, SIZE, 30, '#d3d6d6', 'own');
    l.shade(0, 240, SIZE, 8, 0.25);
    grain(l.c, SIZE, SIZE, 3, 12);
  },
  // Berlin's stucco fronts of the 1890s: every window between pilasters under a pediment,
  // pointed and round by turns, with a panel below (3 bays × 2 floors).
  stucco: (l) => {
    l.plaster(238, 4);
    const white = '#eeebe3';
    for (const row of [0, 1]) {
      const y = row * 256;
      l.rect(0, y + 208, SIZE, 7, white, 'own');
      l.rect(0, y + 246, SIZE, 8, white, 'own');
      l.shade(0, y + 254, SIZE, 5, 0.26);
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        l.rect(cx - 48, y + 218, 96, 26, white, 'own');
        l.shade(cx - 40, y + 223, 80, 16, 0.07);
        surround(l, cx - 34, y + 70, 68, 136, 13);
        for (const x of [cx - 46, cx + 36]) l.shade(x + 3, y + 74, 2, 130, 0.12);
        l.rect(cx - 56, y + 48, 112, 9, white, 'own');
        l.shade(cx - 56, y + 57, 112, 4, 0.24);
        for (const c of [l.c, l.m]) {
          c.fillStyle = c === l.c ? white : '#808080';
          c.beginPath();
          if ((row + col) % 2) {
            c.moveTo(cx - 58, y + 48);
            c.lineTo(cx, y + 18);
            c.lineTo(cx + 58, y + 48);
          } else c.ellipse(cx, y + 48, 58, 28, 0, Math.PI, 0);
          c.fill();
        }
        l.shade(cx - 26, y + 38, 52, 7, 0.16);
        l.window(cx - 34, y + 70, 68, 136, {
          bar: true,
          blind: false,
          sill: false,
          frame: (row * 3 + col) % 4 ? '#5b4a40' : '#efeee9',
        });
      }
    }
  },
  // The storeys below them: deep bands of rustication and a keystone over each window.
  rustic: (l) => {
    l.plaster(236, 5);
    for (const row of [0, 1]) {
      const y = row * 256;
      for (let k = 6; k < 236; k += 29) {
        l.shade(0, y + k, SIZE, 6, 0.3);
        l.shade(0, y + k + 6, SIZE, 3, -0.2);
      }
      l.rect(0, y + 236, SIZE, 14, '#ece8de', 'own');
      l.shade(0, y + 250, SIZE, 6, 0.26);
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        l.rect(cx - 14, y + 30, 28, 34, '#ece8de', 'own');
        l.window(cx - 34, y + 62, 68, 146, { bar: true, blind: false, frame: '#4f423a' });
      }
    }
  },
  // Red clinker, and the same with stone-framed windows (3 bays × 2 floors).
  brick: (l) => bricks(l),
  brickWindows: (l) => {
    bricks(l);
    for (const row of [0, 1])
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        const y = row * 256;
        l.shade(cx - 52, y + 46, 108, 166, 0.2);
        l.rect(cx - 52, y + 44, 104, 164, '#cbb897', 'own');
        l.window(cx - 40, y + 56, 80, 142, { panes: 2, bar: true, blind: false });
      }
  },
  // Log houses, as they still stand here and there in Sporysz.
  wood: (l) => {
    l.rect(0, 0, SIZE, SIZE, '#6e5139', 'tint');
    for (let y = 0; y < SIZE; y += 32) {
      l.shade(0, y, SIZE, 5, 0.45);
      l.shade(0, y + 8, SIZE, 6, -0.1);
      for (let k = 0; k < 14; k++)
        l.shade(l.rnd() * SIZE, y + 6 + l.rnd() * 24, 40 + l.rnd() * 120, 1.5, 0.16);
    }
    for (const row of [0, 1])
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        surround(l, cx - 32, row * 256 + 84, 64, 92, 8);
        l.window(cx - 32, row * 256 + 84, 64, 92, { bar: true, blind: false });
      }
    grain(l.c, SIZE, SIZE, 9, 13);
  },
  // Roof tiles: rows of overlapping, slightly uneven tiles (2.6 m × 2.6 m).
  tiles: (l) => {
    l.rect(0, 0, SIZE, SIZE, grey(205), 'tint');
    const rows = 8;
    const cols = 12;
    const w = SIZE / cols;
    const h = SIZE / rows;
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < cols; k++) {
        const x = k * w;
        const y = r * h;
        l.shade(x, y, w, h, (l.rnd() - 0.5) * 0.24);
        const g = l.c.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, 'rgba(0,0,0,0.34)');
        g.addColorStop(0.35, 'rgba(255,255,255,0.12)');
        g.addColorStop(1, 'rgba(0,0,0,0.06)');
        l.c.fillStyle = g;
        l.c.fillRect(x, y, w, h);
        l.shade(x, y + h - 9, w, 9, 0.3);
      }
    blotches(l.c, SIZE, SIZE, 26, [20, 80], (r) => grey(r() < 0.6 ? 40 : 230, 0.1), 14);
    grain(l.c, SIZE, SIZE, 8, 15);
  },
  sheet: (l) => {
    l.rect(0, 0, SIZE, SIZE, grey(215), 'tint');
    for (let x = 0; x < SIZE; x += 64) {
      l.shade(x, 0, 7, SIZE, 0.28);
      l.shade(x + 7, 0, 5, SIZE, -0.25);
    }
    blotches(l.c, SIZE, SIZE, 24, [20, 90], () => grey(60, 0.07), 16);
    grain(l.c, SIZE, SIZE, 4, 17);
  },
  bitumen: (l) => {
    l.rect(0, 0, SIZE, SIZE, grey(200), 'tint');
    for (let y = 0; y < SIZE; y += 128) l.shade(0, y, SIZE, 4, 0.2);
    blotches(l.c, SIZE, SIZE, 50, [15, 90], (r) => grey(r() < 0.7 ? 70 : 240, 0.13), 18);
    grain(l.c, SIZE, SIZE, 14, 19);
  },
  // Rubble masonry (the bell tower, the castle's lower walls).
  stone: (l) => {
    l.rect(0, 0, SIZE, SIZE, grey(120), 'tint');
    let y = 0;
    while (y < SIZE) {
      const h = Math.min(SIZE - y, 34 + Math.floor(l.rnd() * 22));
      let x = 0;
      while (x < SIZE) {
        const w = Math.min(SIZE - x, 40 + l.rnd() * 70);
        l.c.fillStyle = grey(165 + l.rnd() * 75);
        l.c.beginPath();
        l.c.roundRect(x + 2, y + 2, w - 4, h - 4, 7);
        l.c.fill();
        l.shade(x + 4, y + h - 9, w - 8, 5, 0.12);
        x += w;
      }
      y += h;
    }
    grain(l.c, SIZE, SIZE, 16, 20);
  },
  public: (l) => {
    l.plaster(234, 5);
    for (const row of [0, 1])
      for (const col of [0, 1, 2]) {
        const cx = (col + 0.5) * (SIZE / 3);
        l.window(cx - 62, row * 256 + 60, 124, 130, { panes: 3 });
      }
  },
  concrete: (l) => {
    l.rect(0, 0, SIZE, SIZE, grey(214), 'tint');
    blotches(l.c, SIZE, SIZE, 60, [12, 100], (r) => grey(r() < 0.6 ? 90 : 250, 0.12), 21);
    for (let y = 0; y < SIZE; y += 128) l.shade(0, y, SIZE, 2, 0.14);
    grain(l.c, SIZE, SIZE, 12, 22);
  },
  // Metal cladding pierced with groups of round holes, dark behind (3 × 3 panels).
  perforated: (l) => {
    l.rect(0, 0, SIZE, SIZE, grey(226), 'tint');
    const p = SIZE / 3;
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 3; col++) {
        const [x, y] = [col * p, row * p];
        for (let k = 0; k < 9; k++) {
          // Three sizes of holes, turned from panel to panel.
          const [u, v] = [(k % 3) + 0.5, Math.floor(k / 3) + 0.5];
          const r = [20, 11, 15, 8, 21, 10, 14, 9, 18][(k + row * 2 + col) % 9];
          l.dot(x + (u * p) / 3, y + (v * p) / 3, r, '#26221d');
          if (r < 12) l.dot(x + (u * p) / 3 + 17, y + (v * p) / 3 + 15, 6, '#26221d');
        }
        l.shade(x, y, p, 2, 0.2);
        l.shade(x, y, 2, p, 0.2);
      }
  },
  // A curtain wall: milky glass in black steel, one bay wide and one floor high.
  curtain: (l) => {
    l.rect(0, 0, SIZE, SIZE, '#1c1f22', 'own');
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 5; col++) {
        const [x, y] = [34 + col * 90, 12 + row * 124];
        l.rect(x, y, 84, 118, grey(228 + l.rnd() * 16), 'tint');
        l.shade(x, y, 84, 30, -0.12);
        l.shade(x + 41, y, 2, 118, 0.12);
      }
  },
  // Clear shop glass from floor to ceiling, lit from inside here and there.
  glazing: (l) => {
    l.rect(0, 0, SIZE, SIZE, '#3a3f43', 'own');
    for (let col = 0; col < 4; col++) {
      l.rect(5 + col * 128, 6, 118, 130, '#2b343b', 'glass');
      display(l, 5 + col * 128, 144, 118, 362);
    }
  },
};

/**
 * The building texture array: colour in RGB, the tint/glass mask in alpha. (With `scale`, it is
 * painted as large as ever, and made smaller afterwards.)
 */
export function buildingAtlas(scale = 1): THREE.DataArrayTexture {
  const names = Object.keys(LAYER) as (keyof typeof LAYER)[];
  const colour = canvas(SIZE, SIZE);
  const mask = canvas(SIZE, SIZE);
  const small = scale === 1 ? null : canvas(SIZE * scale, SIZE * scale);
  const size = colour && mask ? SIZE * scale : 1;
  const pixels = ({ c, el }: NonNullable<typeof colour>) => {
    if (!small) return c.getImageData(0, 0, size, size).data;
    small.c.globalCompositeOperation = 'copy';
    small.c.imageSmoothingQuality = 'high';
    small.c.drawImage(el, 0, 0, size, size);
    return small.c.getImageData(0, 0, size, size).data;
  };
  const data = new Uint8Array(size * size * 4 * names.length).fill(255);
  if (colour && mask) {
    for (const name of names) {
      PAINTERS[name](new Layer(colour.c, mask.c, mulberry32(77 + LAYER[name])));
      const a = pixels(colour);
      const b = pixels(mask);
      // Flip rows: texture v runs up, canvas y runs down.
      const at = LAYER[name] * size * size * 4;
      for (let y = 0; y < size; y++) {
        const src = (size - 1 - y) * size * 4;
        const dst = at + y * size * 4;
        for (let x = 0; x < size * 4; x += 4) {
          data[dst + x] = a[src + x];
          data[dst + x + 1] = a[src + x + 1];
          data[dst + x + 2] = a[src + x + 2];
          data[dst + x + 3] = b[src + x];
        }
      }
      drop(a.buffer);
      drop(b.buffer);
    }
    for (const cv of [colour, mask, small]) if (cv) empty(cv.el);
  }
  const t = new THREE.DataArrayTexture(data, size, size, names.length);
  t.format = THREE.RGBAFormat;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
