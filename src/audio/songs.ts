import type { TrackId } from '../tracks/types';
import { mulberry32 } from '../util/rng';

export type SongId = 'menu' | 'coastal' | 'neon';

/** The race song for a track (a track without its own song borrows Coastal's). */
export function trackSong(id: TrackId): SongId {
  return id === 'coastal' || id === 'neon' ? id : 'coastal';
}
export type Instrument = 'bass' | 'lead' | 'arp' | 'kick' | 'snare' | 'hat';

export interface NoteEvent {
  inst: Instrument;
  /** MIDI note (ignored for drums). */
  midi: number;
  /** Length in steps (16th notes). */
  len: number;
  vel: number;
}

export interface Song {
  id: SongId;
  bpm: number;
  /** Total steps (16 per bar); the song loops after the last one. */
  steps: number;
  /** Events starting at each step. */
  events: NoteEvent[][];
}

export const STEPS_PER_BAR = 16;

/** Seconds per step (a 16th note). */
export function stepDuration(song: Song): number {
  return 60 / song.bpm / 4;
}

export function songLength(song: Song): number {
  return song.steps * stepDuration(song);
}

type Chord = [root: number, quality: 'maj' | 'min'];

interface SongSpec {
  id: SongId;
  bpm: number;
  seed: number;
  /** Scale (semitones from the key's tonic) used for passing notes. */
  key: number;
  scale: number[];
  /** One chord per bar; the length sets the song length. */
  chords: Chord[];
  /** Bass rhythm for one bar: 'r' root, 'f' fifth, 'o' octave, '.' rest. */
  bass: string;
  drums: { kick: string; snare: string; hat: string; fill: string };
  arp: boolean;
  leadOctave: number;
  /** Lead notes per bar (density). */
  leadDensity: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** Note names for chord roots in authoring: C4 = 60. */
const N = { C: 48, D: 50, E: 52, F: 53, G: 55, A: 57, B: 59 } as const;

function chordTones([root, q]: Chord): number[] {
  return [root, root + (q === 'maj' ? 4 : 3), root + 7];
}

function nearest(target: number, options: number[]): number {
  let best = options[0];
  for (const o of options) if (Math.abs(o - target) < Math.abs(best - target)) best = o;
  return best;
}

/** Expand a pitch-class set into all octaves within [lo, hi]. */
function spread(pcs: number[], lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (pcs.some((p) => (((m - p) % 12) + 12) % 12 === 0)) out.push(m);
  return out;
}

/**
 * A 2-bar lead motif: onset steps and a contour (scale-step movement). Phrases repeat the
 * motif with the pitches re-fitted to each bar's chord, so the tune is catchy but follows
 * the harmony.
 */
function makeMotif(
  rnd: () => number,
  density: number,
): { at: number; len: number; move: number }[] {
  const strong = [0, 4, 8, 12];
  const notes: { at: number; len: number; move: number }[] = [];
  for (let bar = 0; bar < 2; bar++) {
    const onsets = new Set<number>([0]);
    while (onsets.size < density) {
      const s =
        rnd() < 0.6
          ? strong[Math.floor(rnd() * 4)] + (rnd() < 0.5 ? 0 : 2)
          : Math.floor(rnd() * 16);
      onsets.add(s);
    }
    const sorted = [...onsets].sort((a, b) => a - b);
    sorted.forEach((s, k) => {
      const next = k + 1 < sorted.length ? sorted[k + 1] : 16;
      notes.push({
        at: bar * 16 + s,
        len: Math.max(1, Math.min(next - s, rnd() < 0.3 ? 4 : 2)),
        move: Math.round((rnd() - 0.45) * 4),
      });
    });
  }
  return notes;
}

function build(spec: SongSpec): Song {
  const rnd = mulberry32(spec.seed);
  const bars = spec.chords.length;
  const steps = bars * STEPS_PER_BAR;
  const events: NoteEvent[][] = Array.from({ length: steps }, () => []);
  const push = (step: number, e: NoteEvent) => events[step % steps].push(e);
  const scalePcs = spec.scale.map((s) => (s + spec.key) % 12);
  const lo = spec.leadOctave * 12 + 12;
  const hi = lo + 19;
  const scaleNotes = spread(scalePcs, lo, hi);

  // Two motifs: A for the first half, B for the second; each phrase is 2 bars.
  const motifA = makeMotif(rnd, spec.leadDensity);
  const motifB = makeMotif(rnd, spec.leadDensity + 1);
  let pitch = scaleNotes[Math.floor(scaleNotes.length / 2)];

  for (let bar = 0; bar < bars; bar++) {
    const chord = spec.chords[bar];
    const tones = chordTones(chord);
    const base = bar * STEPS_PER_BAR;
    const lastOfSection = bar % 8 === 7;

    // Bass.
    for (let s = 0; s < 16; s++) {
      const c = spec.bass[s];
      if (!c || c === '.') continue;
      const m = c === 'r' ? tones[0] - 12 : c === 'f' ? tones[2] - 12 : tones[0];
      let len = 1;
      while (s + len < 16 && spec.bass[s + len] === '-') len++;
      push(base + s, { inst: 'bass', midi: m, len: Math.max(1, len), vel: 0.9 });
    }

    // Arpeggio: chord tones up and down in 16ths, an octave above middle.
    if (spec.arp) {
      const arp = [...tones.map((t) => t + 12), tones[0] + 24, tones[2] + 12];
      for (let s = 0; s < 16; s += 1) {
        push(base + s, {
          inst: 'arp',
          midi: arp[s % arp.length],
          len: 1,
          vel: s % 4 === 0 ? 0.8 : 0.5,
        });
      }
    }

    // Lead: phrase from the motif; the first bar of each 4 rests on intros of the loop.
    const motif = bar < bars / 2 ? motifA : motifB;
    const phraseBar = bar % 2;
    const chordNotes = spread(
      tones.map((t) => t % 12),
      lo,
      hi,
    );
    for (const n of motif) {
      if (Math.floor(n.at / 16) !== phraseBar) continue;
      const s = n.at % 16;
      const idx = scaleNotes.indexOf(nearest(pitch, scaleNotes));
      const moved = scaleNotes[Math.max(0, Math.min(scaleNotes.length - 1, idx + n.move))];
      // Strong beats land on chord tones; others may pass through the scale.
      pitch = s % 4 === 0 ? nearest(moved, chordNotes) : moved;
      push(base + s, { inst: 'lead', midi: pitch, len: n.len, vel: s % 4 === 0 ? 0.9 : 0.7 });
    }

    // Drums (with a fill closing every 8 bars).
    const pattern = lastOfSection ? { ...spec.drums, snare: spec.drums.fill } : spec.drums;
    for (const inst of ['kick', 'snare', 'hat'] as const) {
      const p = pattern[inst];
      for (let s = 0; s < 16; s++) {
        if (p[s] === 'x') push(base + s, { inst, midi: 0, len: 1, vel: 1 });
        else if (p[s] === 'o') push(base + s, { inst, midi: 0, len: 1, vel: 0.55 });
      }
    }
  }
  return { id: spec.id, bpm: spec.bpm, steps, events };
}

const C = (n: keyof typeof N, q: 'maj' | 'min' = 'maj'): Chord => [N[n], q];

export const SONGS: Record<SongId, Song> = {
  // Laid-back menu groove: 96 bpm, 16 bars (40 s).
  menu: build({
    id: 'menu',
    bpm: 96,
    seed: 11,
    key: 0,
    scale: MAJOR,
    chords: [
      C('C'),
      C('A', 'min'),
      C('F'),
      C('G'),
      C('C'),
      C('E', 'min'),
      C('F'),
      C('G'),
      C('A', 'min'),
      C('F'),
      C('C'),
      C('G'),
      C('F'),
      C('G'),
      C('C'),
      C('G'),
    ],
    bass: 'r-..f-..r-..o-f-',
    drums: {
      kick: 'x.......x.x.....',
      snare: '....x.......x...',
      hat: 'o.o.o.o.o.o.o.o.',
      fill: '....x.......x.xx',
    },
    arp: true,
    leadOctave: 5,
    leadDensity: 4,
  }),
  // Sunny, bouncy race tune for Coastal Circuit: 138 bpm, 24 bars (41.7 s).
  coastal: build({
    id: 'coastal',
    bpm: 138,
    seed: 23,
    key: 7,
    scale: MAJOR,
    chords: [
      C('G'),
      C('D'),
      C('E', 'min'),
      C('C'),
      C('G'),
      C('D'),
      C('C'),
      C('D'),
      C('E', 'min'),
      C('C'),
      C('G'),
      C('D'),
      C('C'),
      C('D'),
      C('G'),
      C('D'),
      C('C'),
      C('D'),
      C('B', 'min'),
      C('E', 'min'),
      C('C'),
      C('D'),
      C('G'),
      C('D'),
    ],
    bass: 'r.ro.rf.r.ro.f.o',
    drums: {
      kick: 'x...x...x...x...',
      snare: '....x.......x...',
      hat: '..x...x...x...xo',
      fill: '....x.......xxxx',
    },
    arp: false,
    leadOctave: 5,
    leadDensity: 6,
  }),
  // Driving minor synthwave for Neon City: 116 bpm, 24 bars (49.7 s).
  neon: build({
    id: 'neon',
    bpm: 116,
    seed: 77,
    key: 9,
    scale: MINOR,
    chords: [
      C('A', 'min'),
      C('F'),
      C('C'),
      C('G'),
      C('A', 'min'),
      C('F'),
      C('G'),
      C('E'),
      C('D', 'min'),
      C('F'),
      C('A', 'min'),
      C('G'),
      C('D', 'min'),
      C('F'),
      C('G'),
      C('E'),
      C('F'),
      C('G'),
      C('A', 'min'),
      C('A', 'min'),
      C('F'),
      C('G'),
      C('E'),
      C('E'),
    ],
    bass: 'r.rrr.rrr.rrf.ff',
    drums: {
      kick: 'x...x...x...x...',
      snare: '....x.......x...',
      hat: 'oxoxoxoxoxoxoxox',
      fill: '....x...x.x.xxxx',
    },
    arp: true,
    leadOctave: 5,
    leadDensity: 5,
  }),
};
