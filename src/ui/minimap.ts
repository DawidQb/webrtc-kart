import type { Track } from '../tracks/track';

export interface MinimapDot {
  x: number;
  z: number;
  color: string;
  isPlayer: boolean;
  /** Drawn see-through (Time Trial ghost). */
  ghost?: boolean;
}

/** Canvas minimap: track outline + racer dots. */
export class Minimap {
  readonly el: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly outline: Path2D | null = null;
  private readonly bridge: Path2D | null = null;
  private readonly scale: number;
  private readonly ox: number;
  private readonly oz: number;
  private readonly size = 180;

  constructor(private readonly track: Track) {
    this.el = document.createElement('canvas');
    this.el.className = 'minimap';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.el.width = this.size * dpr;
    this.el.height = this.size * dpr;
    this.ctx = this.el.getContext('2d');
    this.ctx?.scale(dpr, dpr);
    let minx = Infinity,
      maxx = -Infinity,
      minz = Infinity,
      maxz = -Infinity;
    for (let i = 0; i < track.n; i++) {
      minx = Math.min(minx, track.px[i]);
      maxx = Math.max(maxx, track.px[i]);
      minz = Math.min(minz, track.pz[i]);
      maxz = Math.max(maxz, track.pz[i]);
    }
    const pad = 12;
    this.scale = (this.size - 2 * pad) / Math.max(maxx - minx, maxz - minz);
    this.ox = pad + (this.size - 2 * pad - (maxx - minx) * this.scale) / 2 - minx * this.scale;
    this.oz = pad + (this.size - 2 * pad - (maxz - minz) * this.scale) / 2 - minz * this.scale;
    if (typeof Path2D !== 'undefined') {
      const p = new Path2D();
      for (let i = 0; i <= track.n; i += 4) {
        const k = i % track.n;
        const [x, y] = this.map(track.px[k], track.pz[k]);
        if (i === 0) p.moveTo(x, y);
        else p.lineTo(x, y);
      }
      p.closePath();
      const way = track.detour;
      if (way)
        for (let k = 0; k < way.n; k += 4) {
          const [x, y] = this.map(way.px[k], way.pz[k]);
          if (k === 0) p.moveTo(x, y);
          else p.lineTo(x, y);
        }
      this.outline = p;
      // Bridges: the raised parts, redrawn on top so the minimap shows which road goes over.
      const bridge = new Path2D();
      let drawing = false;
      for (let i = 0; i <= track.n; i += 2) {
        const k = i % track.n;
        const [x, y] = this.map(track.px[k], track.pz[k]);
        if (track.py[k] > 3) {
          if (!drawing) bridge.moveTo(x, y);
          else bridge.lineTo(x, y);
          drawing = true;
        } else drawing = false;
      }
      this.bridge = track.hasBridge ? bridge : null;
    }
  }

  private map(x: number, z: number): [number, number] {
    return [this.ox + x * this.scale, this.oz + z * this.scale];
  }

  draw(dots: readonly MinimapDot[]): void {
    const c = this.ctx;
    if (!c || !this.outline) return;
    c.clearRect(0, 0, this.size, this.size);
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(0,0,0,0.45)';
    c.lineWidth = 9;
    c.stroke(this.outline);
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.lineWidth = 5;
    c.stroke(this.outline);
    if (this.bridge) {
      c.lineCap = 'butt';
      c.strokeStyle = 'rgba(0,0,0,0.7)';
      c.lineWidth = 10;
      c.stroke(this.bridge);
      c.strokeStyle = '#fff';
      c.lineWidth = 5;
      c.stroke(this.bridge);
    }
    // Start line.
    const s = this.track.pointAt(0, 0);
    const [sx, sy] = this.map(s.x, s.z);
    c.fillStyle = '#111';
    c.fillRect(sx - 2, sy - 5, 4, 10);
    for (const d of [...dots].sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer))) {
      const [x, y] = this.map(d.x, d.z);
      c.globalAlpha = d.ghost ? 0.55 : 1;
      c.beginPath();
      c.arc(x, y, d.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      c.fillStyle = d.color;
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = d.isPlayer ? '#fff' : 'rgba(0,0,0,0.6)';
      c.stroke();
    }
    c.globalAlpha = 1;
  }
}
