import type { AudioEngine } from './engine';

/** Loudness of each part of the sound under water at height `y` (0: the reef; m). */
export function deepMix(y: number): { hum: number; crackle: number; bubbles: number } {
  const down = Math.min(1, Math.max(0, -y / 40));
  return {
    // The deeper, the lower and louder the sea hums …
    hum: 0.35 + 0.65 * down,
    // … while the reef's snapping shrimps, which sound like frying, are only heard up there.
    crackle: (1 - down) ** 2,
    bubbles: 1 - 0.7 * down,
  };
}

/** The sound of being under water: a low hum, the crackle of the reef, bubbles. */
export class Deep {
  private hum: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null =
    null;
  private nextSnap = 0;
  private nextBubble = 0;

  constructor(
    private readonly a: AudioEngine,
    private readonly rnd: () => number = Math.random,
  ) {}

  /** Per frame; `y`: how high the listener is. */
  tick(y: number, paused = false): void {
    const { a, rnd } = this;
    const c = a.ctx;
    if (!c || !a.ready || !a.sfx) return;
    const now = c.currentTime;
    const mix = deepMix(y);
    if (!this.hum) {
      const buffer = a.noiseBuffer();
      if (!buffer) return;
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = 0.4;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      const gain = c.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(a.sfx);
      src.start();
      this.hum = { src, filter, gain };
      this.nextSnap = this.nextBubble = now;
    }
    const slow = 0.75 + 0.25 * Math.sin(now * 0.4);
    this.hum.gain.gain.setTargetAtTime(paused ? 0 : 0.42 * mix.hum * slow, now, 0.2);
    this.hum.filter.frequency.setTargetAtTime(340 - 190 * mix.hum, now, 0.3);
    if (paused) return;
    if (now >= this.nextSnap) {
      if (rnd() < mix.crackle) this.snap(0.35 + 0.65 * rnd() * rnd());
      this.nextSnap = now + 0.03 + rnd() * 0.22;
    }
    if (now >= this.nextBubble) {
      if (rnd() < mix.bubbles) this.bubbles(2 + Math.floor(rnd() * 5));
      this.nextBubble = now + 0.9 + rnd() * 2.6;
    }
  }

  private blip(freq: number, to: number, start: number, dur: number, vol: number): void {
    const c = this.a.ctx!;
    const osc = c.createOscillator();
    const g = c.createGain();
    const t = c.currentTime + start;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.a.sfx!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private snap(loud: number): void {
    const f = 2600 + this.rnd() * 3600;
    this.blip(f, f * 0.5, 0, 0.012, 0.022 * loud);
  }

  private bubbles(n: number): void {
    let at = 0;
    for (let i = 0; i < n; i++) {
      const f = 380 + this.rnd() * 700;
      this.blip(f, f * 2, at, 0.06 + this.rnd() * 0.04, 0.045);
      at += 0.05 + this.rnd() * 0.12;
    }
  }

  dispose(): void {
    if (!this.hum) return;
    this.hum.src.stop();
    this.hum.gain.disconnect();
    this.hum = null;
  }
}
