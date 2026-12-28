import { getSettings, onSettingsChange, type Settings } from '../settings';

/** Slider value (0..1) to gain: squared, so the slider feels even to the ear. */
export function sliderGain(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return c * c;
}

export type ContextFactory = () => AudioContext;

const defaultFactory: ContextFactory = () => {
  const Ctor =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error('WebAudio not supported');
  return new Ctor();
};

/**
 * WebAudio context + Music and SFX buses wired to Settings. The context is created on the
 * first user interaction (browser autoplay rules); until then every sound is a silent no-op.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  music: GainNode | null = null;
  sfx: GainNode | null = null;
  /** Names of sounds played (tests and debugging); null = not recording. */
  log: string[] | null = null;
  private noise: AudioBuffer | null = null;
  private readonly offSettings: () => void;
  private readonly offs: (() => void)[] = [];

  constructor(private readonly factory: ContextFactory = defaultFactory) {
    this.offSettings = onSettingsChange((s) => this.apply(s));
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Create/resume the context. Call from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = this.factory();
      } catch {
        return; // no audio support: stay silent
      }
      const c = this.ctx;
      this.master = c.createGain();
      this.music = c.createGain();
      this.sfx = c.createGain();
      this.music.connect(this.master);
      this.sfx.connect(this.master);
      this.master.connect(c.destination);
      this.apply(getSettings(), true);
    }
    // (Not running can also mean 'interrupted', on iPhones: a call, or another app's sound.)
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  /**
   * Unlock on the first pointer/key/touch interaction with `target`, and again on later ones: a
   * phone stops the sound whenever the player goes to another app or takes a call.
   */
  unlockOnInteraction(target: EventTarget = window): void {
    const handler = () => {
      if (!this.ready) this.unlock();
    };
    for (const type of ['pointerdown', 'keydown', 'touchend']) {
      target.addEventListener(type, handler);
      this.offs.push(() => target.removeEventListener(type, handler));
    }
  }

  /** Apply volumes and mute (smoothly, to avoid clicks). */
  apply(s: Settings, immediate = false): void {
    if (!this.ctx || !this.master || !this.music || !this.sfx) return;
    const t = this.ctx.currentTime;
    const set = (p: AudioParam, v: number) => {
      if (immediate) p.value = v;
      else p.setTargetAtTime(v, t, 0.03);
    };
    set(this.master.gain, s.muted ? 0 : 1);
    set(this.music.gain, sliderGain(s.musicVolume));
    set(this.sfx.gain, sliderGain(s.sfxVolume));
  }

  /** One second of white noise, shared by noise-based sounds. */
  noiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.noise) {
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      let seed = 12345;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        data[i] = (seed / 0x7fffffff) * 2 - 1;
      }
    }
    return this.noise;
  }

  note(name: string): void {
    this.log?.push(name);
  }

  dispose(): void {
    this.offSettings();
    for (const off of this.offs.splice(0)) off();
    void this.ctx?.close();
    this.ctx = null;
  }
}
