import type { AudioEngine } from './engine';
import { SONGS, stepDuration, type NoteEvent, type Song, type SongId } from './songs';

/** How far ahead notes are scheduled (s), and how often the scheduler runs (ms). */
export const LOOKAHEAD = 0.15;
const TICK_MS = 25;
export const CROSSFADE = 1.2;

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Fiddle vibrato rate (Hz) and depth (semitones), and how long a note sounds before it starts. */
export const VIBRATO = { rate: 5.5, depth: 0.2, delay: 0.14 };

/**
 * Vibrato as a wobble of the note's frequency, scheduled as ramps (no extra oscillator per
 * note). Short notes stay straight; held ones swell into it.
 */
export function fiddleVibrato(f: AudioParam, hz: number, t: number, dur: number): void {
  if (dur <= VIBRATO.delay + 0.1) return;
  const half = 0.5 / VIBRATO.rate;
  const ratio = 2 ** (VIBRATO.depth / 12);
  f.setValueAtTime(hz, t + VIBRATO.delay);
  let k = 0;
  for (let at = t + VIBRATO.delay + half / 2; at < t + dur; at += half, k++) {
    f.linearRampToValueAtTime(k % 2 === 0 ? hz * ratio : hz / ratio, at);
  }
}

/** One song playing into its own gain node; steps are placed on absolute times, so loops are gapless. */
class Playback {
  readonly out: GainNode;
  private next = 0;
  stopAt = Infinity;

  constructor(
    private readonly a: AudioEngine,
    readonly song: Song,
    private readonly startAt: number,
  ) {
    this.out = a.ctx!.createGain();
    this.out.gain.value = 0;
    this.out.connect(a.music!);
  }

  /** Time of absolute step n. */
  timeOf(n: number): number {
    return this.startAt + n * stepDuration(this.song);
  }

  /** Schedule every step that starts before `until`. Steps already in the past are skipped. */
  schedule(now: number, until: number): void {
    while (this.timeOf(this.next) < until && this.timeOf(this.next) < this.stopAt) {
      const t = this.timeOf(this.next);
      if (t >= now - 0.01) {
        for (const e of this.song.events[this.next % this.song.steps]) this.play(e, t);
      }
      this.next++;
    }
  }

  private play(e: NoteEvent, t: number): void {
    const c = this.a.ctx!;
    const step = stepDuration(this.song);
    const env = (g: GainNode, peak: number, attack: number, dur: number) => {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.setValueAtTime(peak, t + Math.max(attack, dur - 0.03));
      g.gain.linearRampToValueAtTime(0, t + dur);
    };
    const osc = (
      type: OscillatorType,
      hz: number,
      peak: number,
      dur: number,
      cutoff?: number,
      q?: number,
    ) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(hz, t);
      const g = c.createGain();
      env(g, peak, 0.008, dur);
      if (cutoff) {
        const f = c.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = cutoff;
        if (q) f.Q.value = q;
        o.connect(f).connect(g);
      } else o.connect(g);
      g.connect(this.out);
      o.start(t);
      o.stop(t + dur + 0.02);
      return o;
    };
    const noise = (filter: BiquadFilterType, hz: number, peak: number, dur: number) => {
      const buf = this.a.noiseBuffer();
      if (!buf) return;
      const s = c.createBufferSource();
      s.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = filter;
      f.frequency.value = hz;
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(f).connect(g).connect(this.out);
      s.start(t, (t * 7.3) % 0.8);
      s.stop(t + dur + 0.02);
    };
    const len = e.len * step;
    switch (e.inst) {
      case 'bass':
        osc('square', midiHz(e.midi), 0.16 * e.vel, len * 0.9, 700);
        osc('triangle', midiHz(e.midi), 0.2 * e.vel, len * 0.9);
        break;
      case 'lead': {
        if (this.song.leadVoice === 'fiddle') {
          // Fiddle: a bright sawtooth with a resonant (nasal) edge, bowed in with a softer
          // attack, and a real vibrato on held notes.
          const o = osc('sawtooth', midiHz(e.midi), 0.085 * e.vel, len * 0.92, 2600, 7);
          fiddleVibrato(o.frequency, midiHz(e.midi), t, len * 0.92);
          break;
        }
        const o = osc('square', midiHz(e.midi), 0.075 * e.vel, len * 0.95, 3200);
        // A touch of vibrato on long notes.
        if (len > 0.25) o.frequency.linearRampToValueAtTime(midiHz(e.midi + 0.15), t + len);
        break;
      }
      case 'arp':
        osc('sawtooth', midiHz(e.midi), 0.035 * e.vel, len * 0.8, 1800);
        break;
      case 'acid': {
        // A sawtooth through a resonant filter that snaps shut: the squelch.
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(midiHz(e.midi), t);
        const f = c.createBiquadFilter();
        f.type = 'lowpass';
        f.Q.value = 12;
        f.frequency.setValueAtTime(500 + 2200 * e.vel * e.vel, t);
        f.frequency.exponentialRampToValueAtTime(260, t + len * 1.1);
        const g = c.createGain();
        env(g, 0.17 * e.vel, 0.004, len * 0.95);
        o.connect(f).connect(g).connect(this.out);
        o.start(t);
        o.stop(t + len + 0.02);
        break;
      }
      case 'dum': {
        // The middle of the goblet drum's skin: a round, low tone that drops a little.
        const o = c.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(128, t);
        o.frequency.exponentialRampToValueAtTime(82, t + 0.09);
        const g = c.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.4 * e.vel, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        o.connect(g).connect(this.out);
        o.start(t);
        o.stop(t + 0.36);
        break;
      }
      case 'tek':
        // Its rim: short, high and ringing.
        noise('bandpass', 3600, 0.3 * e.vel, 0.07);
        osc('triangle', 620, 0.13 * e.vel, 0.05);
        break;
      case 'kick': {
        const o = c.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(150, t);
        o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
        const g = c.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.5 * e.vel, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        o.connect(g).connect(this.out);
        o.start(t);
        o.stop(t + 0.25);
        break;
      }
      case 'snare':
        noise('bandpass', 1800, 0.22 * e.vel, 0.16);
        osc('triangle', 190, 0.12 * e.vel, 0.08);
        break;
      case 'hat':
        noise('highpass', 7000, 0.07 * e.vel, 0.05);
        break;
    }
  }

  fade(to: number, at: number, dur: number): void {
    const g = this.out.gain;
    g.setValueAtTime(g.value, at);
    g.linearRampToValueAtTime(to, at + dur);
  }

  dispose(): void {
    this.out.disconnect();
  }
}

/** Background music: plays one looping song at a time, crossfading on change. */
export class MusicPlayer {
  private current: Playback | null = null;
  private fading: Playback[] = [];
  private wanted: SongId | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly a: AudioEngine) {}

  get playing(): SongId | null {
    return this.current?.song.id ?? null;
  }

  /** Switch to a song (no-op if it's already playing). Starts once audio is unlocked. */
  play(id: SongId): void {
    this.wanted = id;
    this.tick();
  }

  stop(): void {
    this.wanted = null;
    this.tick();
  }

  /** Run the scheduler on a timer (browser). Tests call tick() directly. */
  start(): void {
    this.timer ??= setInterval(() => this.tick(), TICK_MS);
  }

  tick(): void {
    const c = this.a.ctx;
    if (!c || !this.a.ready || !this.a.music) return;
    const now = c.currentTime;
    if (this.wanted !== this.playing) {
      if (this.current) {
        this.current.fade(0, now, CROSSFADE);
        this.current.stopAt = now + CROSSFADE;
        this.fading.push(this.current);
        this.current = null;
      }
      if (this.wanted) {
        this.current = new Playback(this.a, SONGS[this.wanted], now + 0.05);
        this.current.fade(1, now, CROSSFADE);
        this.a.note(`music-${this.wanted}`);
      }
    }
    this.current?.schedule(now, now + LOOKAHEAD);
    for (const p of this.fading) p.schedule(now, now + LOOKAHEAD);
    // Drop faded-out songs once their last notes have rung out.
    this.fading = this.fading.filter((p) => {
      if (now < p.stopAt + 1) return true;
      p.dispose();
      return false;
    });
  }

  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.current?.dispose();
    for (const p of this.fading) p.dispose();
  }
}
