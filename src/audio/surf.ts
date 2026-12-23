import type { Weather } from '../tracks/baltic/sea';
import type { AudioEngine } from './engine';

/** Loudness of each part of the sea's sound in this weather (0..1). */
export function seaMix(w: Weather): { surf: number; wind: number; rain: number; gulls: number } {
  return {
    surf: Math.min(1, 0.22 + w.waves * 0.3),
    wind: Math.min(1, Math.max(0, (w.wind - 3) / 7)),
    rain: Math.min(1, Math.max(0, (w.storm - 0.15) / 0.6)),
    gulls: 1 - 0.75 * w.storm,
  };
}

/**
 * A herring gull's long call: a few falling cries, each quicker and lower than the last.
 * `pitch`: every bird has its own (about 1).
 */
export function gullCall(a: AudioEngine, gain = 1, pitch = 1, cries = 4): void {
  const c = a.ctx;
  if (!c || !a.sfx || gain <= 0.001) return;
  a.note('gull');
  const beak = c.createBiquadFilter();
  beak.type = 'bandpass';
  beak.frequency.value = 1900 * pitch;
  beak.Q.value = 1.1;
  beak.connect(a.sfx);
  let t0 = c.currentTime;
  for (let i = 0; i < cries; i++) {
    const dur = 0.42 - i * 0.05;
    const top = (1320 - i * 45) * pitch;
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(top * 0.72, t0);
    osc.frequency.linearRampToValueAtTime(top, t0 + dur * 0.22);
    osc.frequency.linearRampToValueAtTime(top * 0.62, t0 + dur);
    const env = c.createGain();
    const peak = 0.13 * gain * (1 - i * 0.12);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.04);
    env.gain.linearRampToValueAtTime(peak * 0.7, t0 + dur * 0.6);
    env.gain.linearRampToValueAtTime(0, t0 + dur);
    osc.connect(env).connect(beak);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
    t0 += dur + 0.07;
  }
}

interface Layer {
  src: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
}

/** The sound of the sea all round the track: surf, wind, rain and gulls, as the weather is. */
export class Surf {
  private layers: Record<'surf' | 'hiss' | 'wind' | 'rain', Layer> | null = null;
  private nextGull = 0;

  constructor(
    private readonly a: AudioEngine,
    private readonly rnd: () => number = Math.random,
  ) {}

  private layer(type: BiquadFilterType, freq: number, q: number, rate: number): Layer | null {
    const c = this.a.ctx;
    const buffer = this.a.noiseBuffer();
    if (!c || !buffer || !this.a.sfx) return null;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = rate;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = c.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.a.sfx);
    src.start();
    return { src, filter, gain };
  }

  /** Per frame. */
  tick(w: Weather, paused = false): void {
    const c = this.a.ctx;
    if (!c || !this.a.ready) return;
    if (!this.layers) {
      const surf = this.layer('lowpass', 420, 0.3, 0.5);
      const hiss = this.layer('bandpass', 2600, 0.5, 0.8);
      const wind = this.layer('bandpass', 420, 5, 0.6);
      const rain = this.layer('highpass', 5200, 0.4, 1);
      if (!surf || !hiss || !wind || !rain) return;
      this.layers = { surf, hiss, wind, rain };
    }
    const mix = seaMix(w);
    const now = c.currentTime;
    const on = paused ? 0 : 1;
    // Waves roll in, break with a hiss, and draw back: one every six seconds or so.
    const roll = 0.5 + 0.5 * Math.sin(now * 1.03) * Math.sin(now * 0.31 + 1);
    const gust = 0.55 + 0.45 * Math.sin(now * 0.7) * Math.sin(now * 0.23 + 2);
    const { surf, hiss, wind, rain } = this.layers;
    const ease = (l: Layer, v: number) => l.gain.gain.setTargetAtTime(v * on, now, 0.12);
    ease(surf, 0.34 * mix.surf * (0.45 + 0.55 * roll));
    ease(hiss, 0.07 * mix.surf * roll * roll);
    ease(wind, 0.5 * mix.wind * gust);
    wind.filter.frequency.setTargetAtTime(330 + 330 * gust * mix.wind, now, 0.2);
    ease(rain, 0.05 * mix.rain);
    if (paused || now < this.nextGull) return;
    if (this.nextGull > 0 && this.rnd() < mix.gulls) {
      const near = this.rnd();
      gullCall(
        this.a,
        0.25 + 0.75 * near * near,
        0.88 + this.rnd() * 0.26,
        2 + Math.floor(this.rnd() * 4),
      );
    }
    this.nextGull = now + 1.6 + this.rnd() * 3.6;
  }

  dispose(): void {
    for (const l of Object.values(this.layers ?? {})) {
      l.src.stop();
      l.gain.disconnect();
    }
    this.layers = null;
  }
}
