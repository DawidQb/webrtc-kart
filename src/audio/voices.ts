import type { AudioEngine } from './engine';

/** Engine pitch (Hz) for a forward speed (m/s); a boost revs it higher. */
export function enginePitch(speed: number, boosting: boolean): number {
  const base = 55 + Math.min(Math.abs(speed), 34) * 5.2;
  return boosting ? base * 1.15 : base;
}

/** Loudness falloff with distance from the listener (1 up close, 0 beyond `max`). */
export function distanceGain(d: number, max = 110): number {
  if (d >= max) return 0;
  return Math.min(1, 1 / (1 + Math.max(0, d - 4) / 12)) * (1 - d / max);
}

/** Continuous per-kart sound: engine drone + drift screech. */
export class KartVoice {
  private readonly oscA: OscillatorNode;
  private readonly oscB: OscillatorNode;
  private readonly filter: BiquadFilterNode;
  private readonly engineGain: GainNode;
  private readonly screech: AudioBufferSourceNode | null = null;
  private readonly screechGain: GainNode;
  private readonly out: GainNode;

  constructor(
    private readonly a: AudioEngine,
    /** Base loudness (the player's own kart is louder than others). */
    private readonly level: number,
  ) {
    const c = a.ctx!;
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.out.connect(a.sfx!);
    this.oscA = c.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscB = c.createOscillator();
    this.oscB.type = 'square';
    this.filter = c.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 2;
    this.engineGain = c.createGain();
    this.engineGain.gain.value = 0.12;
    this.oscA.connect(this.filter);
    this.oscB.connect(this.filter);
    this.filter.connect(this.engineGain).connect(this.out);
    this.oscA.start();
    this.oscB.start();
    const buf = a.noiseBuffer();
    this.screechGain = c.createGain();
    this.screechGain.gain.value = 0;
    if (buf) {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2300;
      bp.Q.value = 5;
      src.connect(bp).connect(this.screechGain).connect(this.out);
      src.start();
      this.screech = src;
    }
  }

  update(o: {
    speed: number;
    throttle: number;
    boosting: boolean;
    drifting: boolean;
    distance: number;
    paused: boolean;
  }): void {
    const c = this.a.ctx!;
    const t = c.currentTime;
    const f = enginePitch(o.speed, o.boosting);
    this.oscA.frequency.setTargetAtTime(f, t, 0.05);
    this.oscB.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.filter.frequency.setTargetAtTime(500 + Math.abs(o.speed) * 45, t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.09 + 0.07 * o.throttle, t, 0.08);
    const sp = Math.min(1, Math.abs(o.speed) / 15);
    this.screechGain.gain.setTargetAtTime(o.drifting ? 0.09 * sp : 0, t, 0.04);
    const g = o.paused ? 0 : this.level * distanceGain(o.distance);
    this.out.gain.setTargetAtTime(g, t, 0.05);
  }

  dispose(): void {
    const t = this.a.ctx?.currentTime ?? 0;
    this.out.gain.setTargetAtTime(0, t, 0.02);
    for (const s of [this.oscA, this.oscB, this.screech]) s?.stop(t + 0.1);
    setTimeout(() => this.out.disconnect(), 200);
  }
}
