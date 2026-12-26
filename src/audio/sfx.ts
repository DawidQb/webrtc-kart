import type { DriftTier } from '../game/kart-physics';
import type { ItemKind } from '../game/items';
import type { AudioEngine } from './engine';

/** Plays a short synthesized sound into the SFX bus. `gain` scales it (distance etc.). */
type Sfx = (a: AudioEngine, gain?: number) => void;

interface Tone {
  type?: OscillatorType;
  freq: number;
  /** Frequency at the end (exponential glide). */
  to?: number;
  start?: number;
  dur: number;
  vol?: number;
  attack?: number;
}

function tone(a: AudioEngine, gain: number, o: Tone): void {
  const c = a.ctx;
  if (!c || !a.sfx || gain <= 0.001) return;
  const t0 = c.currentTime + (o.start ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'square';
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + o.dur);
  const peak = (o.vol ?? 0.2) * gain;
  const attack = o.attack ?? 0.005;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  osc.connect(g).connect(a.sfx);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.02);
}

interface Noise {
  dur: number;
  vol?: number;
  filter?: BiquadFilterType;
  freq: number;
  to?: number;
  q?: number;
  start?: number;
  attack?: number;
}

function noise(a: AudioEngine, gain: number, o: Noise): void {
  const c = a.ctx;
  const buf = a.noiseBuffer();
  if (!c || !a.sfx || !buf || gain <= 0.001) return;
  const t0 = c.currentTime + (o.start ?? 0);
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = o.filter ?? 'bandpass';
  f.frequency.setValueAtTime(o.freq, t0);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + o.dur);
  f.Q.value = o.q ?? 1;
  const g = c.createGain();
  const peak = (o.vol ?? 0.3) * gain;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + (o.attack ?? 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
  src.connect(f).connect(g).connect(a.sfx);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + o.dur + 0.02);
}

export const SFX = {
  countdown: ((a, g = 1) => {
    a.note('countdown');
    tone(a, g, { type: 'square', freq: 523, dur: 0.22, vol: 0.18 });
  }) as Sfx,
  go: ((a, g = 1) => {
    a.note('go');
    tone(a, g, { type: 'square', freq: 1046, dur: 0.6, vol: 0.18 });
    tone(a, g, { type: 'triangle', freq: 523, dur: 0.6, vol: 0.15 });
  }) as Sfx,
  wall: (a: AudioEngine, impact: number, g = 1) => {
    a.note('wall');
    const v = Math.min(1, impact / 12);
    tone(a, g, { type: 'sine', freq: 110, to: 45, dur: 0.25, vol: 0.4 * v + 0.1 });
    noise(a, g, { filter: 'lowpass', freq: 900, dur: 0.12, vol: 0.3 * v + 0.05 });
  },
  land: (a: AudioEngine, impact: number, g = 1) => {
    a.note('land');
    tone(a, g, { type: 'sine', freq: 90, to: 50, dur: 0.18, vol: Math.min(0.35, impact / 25) });
  },
  miniTurbo: (a: AudioEngine, tier: DriftTier, g = 1) => {
    a.note(`mini-turbo-${tier}`);
    const top = tier >= 2 ? 1400 : 900;
    tone(a, g, { type: 'sawtooth', freq: 300, to: top, dur: 0.35, vol: 0.12 });
    noise(a, g, { filter: 'highpass', freq: 1500, to: 4000, dur: 0.4, vol: 0.12 });
  },
  driftTier: (a: AudioEngine, tier: DriftTier, g = 1) => {
    a.note(`drift-tier-${tier}`);
    tone(a, g, { type: 'triangle', freq: tier >= 2 ? 1318 : 988, dur: 0.12, vol: 0.12 });
  },
  boost: ((a, g = 1) => {
    a.note('boost');
    noise(a, g, { filter: 'bandpass', freq: 400, to: 2500, q: 0.8, dur: 0.7, vol: 0.35 });
    tone(a, g, { type: 'sawtooth', freq: 80, to: 220, dur: 0.6, vol: 0.12 });
  }) as Sfx,
  pickup: ((a, g = 1) => {
    a.note('pickup');
    [659, 784, 988, 1318].forEach((f, k) =>
      tone(a, g, { type: 'square', freq: f, start: k * 0.05, dur: 0.09, vol: 0.1 }),
    );
  }) as Sfx,
  use: (a: AudioEngine, kind: ItemKind, g = 1) => {
    a.note(`use-${kind}`);
    switch (kind) {
      case 'turbo':
        noise(a, g, { filter: 'bandpass', freq: 500, to: 3000, q: 0.8, dur: 0.8, vol: 0.35 });
        tone(a, g, { type: 'sawtooth', freq: 100, to: 300, dur: 0.7, vol: 0.12 });
        break;
      case 'oil':
        noise(a, g, { filter: 'lowpass', freq: 700, to: 200, dur: 0.35, vol: 0.4 });
        tone(a, g, { type: 'sine', freq: 180, to: 70, dur: 0.3, vol: 0.2 });
        break;
      case 'puck':
        tone(a, g, { type: 'square', freq: 1600, to: 300, dur: 0.3, vol: 0.12 });
        tone(a, g, { type: 'sawtooth', freq: 800, to: 150, dur: 0.3, vol: 0.08 });
        break;
      case 'bubble':
        for (const [k, f] of [420, 620, 880].entries())
          tone(a, g, { type: 'sine', freq: f, to: f * 1.5, start: k * 0.07, dur: 0.2, vol: 0.16 });
        break;
      case 'hook':
        noise(a, g, { filter: 'bandpass', freq: 900, to: 3500, q: 2, dur: 0.25, vol: 0.25 });
        tone(a, g, { type: 'triangle', freq: 1900, dur: 0.18, start: 0.2, vol: 0.14 });
        break;
      case 'spring':
        for (let k = 0; k < 5; k++)
          tone(a, g, {
            type: 'triangle',
            freq: 180 + k * 70,
            to: 340 + k * 90,
            start: k * 0.06,
            dur: 0.1,
            vol: 0.2 - k * 0.025,
          });
        break;
      case 'magnet':
        for (const f of [110, 112.5, 220])
          tone(a, g, { type: 'sawtooth', freq: f, to: f * 1.35, dur: 0.8, vol: 0.07, attack: 0.1 });
        break;
      case 'boomerang':
        for (let k = 0; k < 4; k++)
          noise(a, g, {
            filter: 'bandpass',
            freq: 700,
            to: 1500,
            q: 3,
            start: k * 0.12,
            dur: 0.11,
            vol: 0.3 - k * 0.05,
          });
        break;
      case 'ghost':
        tone(a, g, { type: 'sine', freq: 520, to: 260, dur: 0.9, vol: 0.14, attack: 0.15 });
        tone(a, g, { type: 'sine', freq: 780, to: 400, dur: 0.9, vol: 0.08, attack: 0.25 });
        break;
      case 'decoy':
        tone(a, g, { type: 'square', freq: 988, to: 660, dur: 0.12, vol: 0.08 });
        tone(a, g, { type: 'square', freq: 660, to: 988, start: 0.13, dur: 0.12, vol: 0.08 });
        break;
      case 'swap':
        tone(a, g, { type: 'triangle', freq: 300, to: 1200, dur: 0.95, vol: 0.13, attack: 0.1 });
        tone(a, g, { type: 'triangle', freq: 1200, to: 300, dur: 0.95, vol: 0.1, attack: 0.1 });
        break;
      case 'ramp':
        for (let k = 0; k < 3; k++) {
          tone(a, g, { type: 'sine', freq: 170, to: 90, start: k * 0.09, dur: 0.1, vol: 0.3 });
          noise(a, g, { filter: 'lowpass', freq: 1400, start: k * 0.09, dur: 0.06, vol: 0.2 });
        }
        break;
    }
  },
  /** A bubble bursts, or a hook is shaken off. */
  block: ((a, g = 1) => {
    a.note('block');
    noise(a, g, { filter: 'highpass', freq: 2200, dur: 0.09, vol: 0.35 });
    tone(a, g, { type: 'sine', freq: 1300, to: 380, dur: 0.16, vol: 0.2 });
  }) as Sfx,
  /** Two karts have changed places. */
  swapped: ((a, g = 1) => {
    a.note('swapped');
    noise(a, g, { filter: 'bandpass', freq: 3000, to: 500, q: 1, dur: 0.3, vol: 0.3 });
    [523, 784, 1047].forEach((f, k) =>
      tone(a, g, { type: 'triangle', freq: f, start: k * 0.05, dur: 0.18, vol: 0.12 }),
    );
  }) as Sfx,
  /** A boomerang caught. */
  caught: ((a, g = 1) => {
    a.note('caught');
    noise(a, g, { filter: 'lowpass', freq: 1200, dur: 0.05, vol: 0.4 });
    tone(a, g, { type: 'square', freq: 880, to: 1175, dur: 0.12, vol: 0.1 });
  }) as Sfx,
  /** Something is after the player (`near`: 0 far off, 1 here). */
  alert(a: AudioEngine, near: number, g = 1): void {
    a.note('alert');
    tone(a, g, { type: 'square', freq: 740 + 520 * near, dur: 0.07, vol: 0.06 + 0.07 * near });
  },
  spinOut: ((a, g = 1) => {
    a.note('spin-out');
    for (let k = 0; k < 4; k++) {
      tone(a, g, {
        type: 'triangle',
        freq: 700 - k * 110,
        to: 500 - k * 110,
        start: k * 0.11,
        dur: 0.11,
        vol: 0.14,
      });
    }
    noise(a, g, { filter: 'bandpass', freq: 2500, q: 4, dur: 0.6, vol: 0.12 });
  }) as Sfx,
  /** A kart drives into deep water. */
  splash(a: AudioEngine, speed: number, gain = 1): void {
    a.note('splash');
    const v = Math.min(1, 0.3 + speed / 24);
    noise(a, gain, { dur: 0.55, vol: 0.4 * v, filter: 'lowpass', freq: 2600, to: 380 });
    noise(a, gain, { dur: 0.8, vol: 0.14 * v, filter: 'highpass', freq: 3200, start: 0.06 });
  },
  /** A wave breaks over the pier. */
  crash(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('crash');
    noise(a, gain, { dur: 1.7, vol: 0.62, filter: 'lowpass', freq: 900, to: 110, attack: 0.08 });
    noise(a, gain, {
      dur: 1.9,
      vol: 0.2,
      filter: 'highpass',
      freq: 2400,
      start: 0.12,
      attack: 0.2,
    });
  },
  /** One of the guns of a saluting battery. */
  gun(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('gun');
    noise(a, gain, { dur: 0.9, vol: 0.7, filter: 'lowpass', freq: 1500, to: 70 });
    tone(a, gain, { type: 'sine', freq: 95, to: 32, dur: 0.6, vol: 0.5 });
  },
  /** Church bells: two of them, answering each other. */
  bell(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('bell');
    for (let i = 0; i < 5; i++) {
      const f = i % 2 ? 392 : 523;
      // A bell's partials: hum, prime, minor third, fifth, octave.
      for (const [k, v] of [
        [0.5, 0.05],
        [1, 0.08],
        [1.2, 0.05],
        [1.5, 0.03],
        [2, 0.03],
      ])
        tone(a, gain, { type: 'sine', freq: f * k, dur: 1.9 / k, vol: v, start: i * 0.62 });
    }
  },
  /** A firework bursting: a thump, then the crackle. */
  firework(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('firework');
    noise(a, gain, { dur: 0.45, vol: 0.32, filter: 'lowpass', freq: 900, to: 90 });
    noise(a, gain, {
      dur: 0.9,
      vol: 0.05,
      filter: 'highpass',
      freq: 5200,
      start: 0.18,
      attack: 0.1,
    });
  },
  /** Thousands of tons of rock falling into the sea. */
  collapse(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('collapse');
    noise(a, gain, { dur: 4.2, vol: 0.8, filter: 'lowpass', freq: 240, to: 45, attack: 0.25 });
    noise(a, gain, { dur: 2.2, vol: 0.3, filter: 'bandpass', freq: 700, to: 160, attack: 0.3 });
    noise(a, gain, { dur: 3, vol: 0.3, filter: 'highpass', freq: 1600, start: 1.5, attack: 0.5 });
  },
  /** Through the canvas of a painting: a soft tear, and a shimmer of small bells. */
  gate(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('gate');
    noise(a, gain, {
      dur: 0.5,
      vol: 0.16,
      filter: 'bandpass',
      freq: 500,
      to: 3800,
      q: 0.8,
      attack: 0.09,
    });
    [784, 1175, 1568, 2349].forEach((freq, i) =>
      tone(a, gain, { type: 'sine', freq, dur: 0.7 - i * 0.08, vol: 0.05, start: 0.05 + i * 0.05 }),
    );
  },
  /** One stroke of the museum's great clock. */
  toll(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('toll');
    for (const [k, v] of [
      [0.5, 0.1],
      [1, 0.13],
      [1.19, 0.07],
      [1.5, 0.04],
      [2.01, 0.05],
      [2.74, 0.02],
    ])
      tone(a, gain, { type: 'sine', freq: 233 * k, dur: 2.6 / Math.sqrt(k), vol: v });
    noise(a, gain, { dur: 0.05, vol: 0.12, filter: 'bandpass', freq: 1400 });
  },
  /** A whale sings: long notes that slide, far below and a little above, with an echo. */
  whale(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('whale');
    // [start, from, to, how long]
    for (const [start, freq, to, dur] of [
      [0, 110, 196, 1.9],
      [1.7, 196, 147, 1.6],
      [3.1, 294, 440, 0.9],
      [3.9, 440, 247, 1.8],
    ])
      for (const [late, loud] of [
        [0, 1],
        [0.45, 0.35],
      ]) {
        const at = { freq, to, dur, start: start + late, attack: dur * 0.35 };
        tone(a, gain * loud, { ...at, type: 'sine', vol: 0.15 });
        tone(a, gain * loud, {
          ...at,
          type: 'triangle',
          freq: freq * 2.01,
          to: to * 1.99,
          vol: 0.03,
        });
      }
  },
  /** A great burst of bubbles from the depths. */
  bubbles(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('bubbles');
    noise(a, gain, { dur: 2.4, vol: 0.16, filter: 'lowpass', freq: 260, to: 900, attack: 0.5 });
    for (let i = 0; i < 16; i++) {
      const freq = 240 + ((i * 137) % 520);
      const start = 0.1 + i * 0.13 + ((i * 7) % 5) * 0.02;
      tone(a, gain, { type: 'sine', freq, to: freq * 2.1, dur: 0.09, vol: 0.09, start });
    }
  },
  /** The corals begin to spawn: small glass bells, higher and higher. */
  spawning(a: AudioEngine, gain = 1): void {
    a.note('spawning');
    [523, 659, 784, 988, 1175, 1319, 1568, 1976, 2349].forEach((freq, i) => {
      tone(a, gain, { type: 'sine', freq, dur: 1.5, vol: 0.075, start: i * 0.14 });
      tone(a, gain, { type: 'sine', freq: freq * 2.76, dur: 0.5, vol: 0.018, start: i * 0.14 });
    });
  },
  /** The scream that goes through nature: a wavering cry, more wind than voice. */
  scream(a: AudioEngine, gain = 1): void {
    if (gain < 0.02) return;
    a.note('scream');
    tone(a, gain, { type: 'sawtooth', freq: 520, to: 830, dur: 0.5, vol: 0.05, attack: 0.12 });
    tone(a, gain, {
      type: 'sawtooth',
      freq: 830,
      to: 330,
      dur: 1.2,
      vol: 0.055,
      attack: 0.1,
      start: 0.4,
    });
    tone(a, gain, {
      type: 'triangle',
      freq: 845,
      to: 322,
      dur: 1.2,
      vol: 0.08,
      attack: 0.1,
      start: 0.4,
    });
    noise(a, gain, {
      dur: 1.7,
      vol: 0.12,
      filter: 'bandpass',
      freq: 900,
      to: 380,
      q: 3,
      attack: 0.35,
    });
  },
  wings: ((a, g = 1) => {
    a.note('wings');
    // A pigeon taking off claps its wings, quick at first.
    for (let k = 0; k < 7; k++) {
      const start = k * 0.075 + k * k * 0.004;
      const vol = 0.75 * (1 - k * 0.11);
      noise(a, g, { filter: 'bandpass', freq: 1500, to: 600, q: 1.1, start, dur: 0.07, vol });
    }
  }) as Sfx,
  lap: ((a, g = 1) => {
    a.note('lap');
    tone(a, g, { type: 'triangle', freq: 880, dur: 0.15, vol: 0.15 });
    tone(a, g, { type: 'triangle', freq: 1175, start: 0.12, dur: 0.25, vol: 0.15 });
  }) as Sfx,
  finish: ((a, g = 1) => {
    a.note('finish');
    const notes = [523, 659, 784, 1046, 784, 1046];
    notes.forEach((f, k) =>
      tone(a, g, {
        type: 'square',
        freq: f,
        start: k * 0.13,
        dur: k === notes.length - 1 ? 0.6 : 0.14,
        vol: 0.13,
      }),
    );
    notes.forEach((f, k) =>
      tone(a, g, { type: 'triangle', freq: f / 2, start: k * 0.13, dur: 0.14, vol: 0.1 }),
    );
  }) as Sfx,
};
