import type { AudioEngine } from './engine';

/** Who is calling. */
export type Caller = 'pigeon' | 'collared' | 'woodpigeon';

interface Syllable {
  /** Seconds from the start of the call. */
  at: number;
  dur: number;
  /** Pitch at the start, the middle and the end (Hz). */
  freq: [number, number, number];
  vol: number;
  /** How strongly the throat rolls (0: a clear note). */
  roll?: number;
}

/**
 * Three birds, three songs. The town pigeon rolls its long "ooo-roo-coo"; the collared dove
 * calls a clear "coo-COOO-coo", over and over; the wood pigeon has five hoarse notes.
 */
export const CALLS: Record<Caller, Syllable[]> = {
  pigeon: [
    { at: 0, dur: 0.34, freq: [250, 300, 285], vol: 0.6, roll: 0.5 },
    { at: 0.36, dur: 0.75, freq: [290, 390, 300], vol: 1, roll: 0.85 },
    { at: 1.16, dur: 0.42, freq: [280, 320, 245], vol: 0.75, roll: 0.6 },
  ],
  collared: [0, 1.75].flatMap((t) => [
    { at: t, dur: 0.3, freq: [470, 505, 495] as [number, number, number], vol: 0.65 },
    { at: t + 0.36, dur: 0.66, freq: [540, 590, 560] as [number, number, number], vol: 1 },
    { at: t + 1.12, dur: 0.24, freq: [490, 500, 465] as [number, number, number], vol: 0.55 },
  ]),
  woodpigeon: [
    { at: 0, dur: 0.28, freq: [400, 420, 410], vol: 0.6, roll: 0.25 },
    { at: 0.33, dur: 0.55, freq: [430, 465, 440], vol: 1, roll: 0.3 },
    { at: 0.95, dur: 0.5, freq: [425, 440, 415], vol: 0.9, roll: 0.3 },
    { at: 1.6, dur: 0.24, freq: [440, 450, 430], vol: 0.7, roll: 0.25 },
    { at: 1.9, dur: 0.34, freq: [415, 420, 385], vol: 0.6, roll: 0.25 },
  ],
};

/** One bird calls once. `pitch`: every bird has its own (about 1). */
export function coo(a: AudioEngine, who: Caller, gain = 1, pitch = 1): void {
  const c = a.ctx;
  if (!c || !a.sfx || gain <= 0.001) return;
  a.note(`coo-${who}`);
  const throat = c.createBiquadFilter();
  throat.type = 'lowpass';
  throat.frequency.value = 1100;
  throat.connect(a.sfx);
  for (const s of CALLS[who]) {
    const t0 = c.currentTime + s.at;
    const osc = c.createOscillator();
    osc.type = 'triangle';
    const [f0, f1, f2] = s.freq.map((f) => f * pitch);
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.linearRampToValueAtTime(f1, t0 + s.dur * 0.45);
    osc.frequency.linearRampToValueAtTime(f2, t0 + s.dur);
    const env = c.createGain();
    const peak = 0.32 * s.vol * gain;
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + s.dur * 0.3);
    env.gain.linearRampToValueAtTime(peak * 0.8, t0 + s.dur * 0.7);
    env.gain.linearRampToValueAtTime(0, t0 + s.dur);
    osc.connect(env);
    if (s.roll) {
      // The rolling "r": the note's loudness trembles some 24 times a second.
      const tremble = c.createGain();
      tremble.gain.value = 1 - s.roll / 2;
      const lfo = c.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 24 * pitch;
      const depth = c.createGain();
      depth.gain.value = s.roll / 2;
      lfo.connect(depth).connect(tremble.gain);
      lfo.start(t0);
      lfo.stop(t0 + s.dur + 0.02);
      env.connect(tremble).connect(throat);
    } else env.connect(throat);
    osc.start(t0);
    osc.stop(t0 + s.dur + 0.02);
  }
}

/** Birds cooing round the track, near and far, for as long as `tick` is called. */
export class Cooing {
  private next = 0;
  private who = 0;

  constructor(
    private readonly a: AudioEngine,
    private readonly rnd: () => number = Math.random,
  ) {}

  /** Per frame: start the next call when it is due. */
  tick(paused = false): void {
    const now = this.a.ctx?.currentTime;
    if (now === undefined || !this.a.ready || paused || now < this.next) return;
    // Collared doves are heard as often as all the town's pigeons; wood pigeons now and then.
    const turn: Caller[] = ['pigeon', 'collared', 'pigeon', 'collared', 'woodpigeon'];
    const near = this.rnd();
    coo(
      this.a,
      turn[this.who++ % turn.length],
      0.35 + 0.65 * near * near,
      0.93 + this.rnd() * 0.14,
    );
    this.next = now + 0.9 + this.rnd() * 1.7;
  }
}
