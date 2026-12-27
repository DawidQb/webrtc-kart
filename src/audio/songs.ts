import type { TrackId } from '../tracks/types';
import { mulberry32 } from '../util/rng';

export type SongId =
  | 'menu'
  | 'coastal'
  | 'neon'
  | 'zywiec'
  | 'kielce'
  | 'neukoelln'
  | 'pigeons'
  | 'baltic'
  | 'malta'
  | 'paintings'
  | 'reef';

/** The race song for a track: a song id per track id (the true-scale towns share their town's song). */
export function trackSong(id: TrackId): SongId {
  if (id === 'zywiec-real') return 'zywiec';
  if (id === 'kielce-real' || id === 'kielce-hd') return 'kielce';
  return id === 'neukoelln-real' ? 'neukoelln' : id;
}

/** How the lead sounds: a plain square, or a bright, nasal fiddle with vibrato. */
export type LeadVoice = 'square' | 'fiddle';
/** `acid`: a squelching techno bass line; `dum` and `tek`: a goblet drum's low and high strokes. */
export type Instrument =
  'bass' | 'lead' | 'arp' | 'acid' | 'kick' | 'snare' | 'hat' | 'dum' | 'tek';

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
  leadVoice: LeadVoice;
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
  /** Bass rhythm for one bar: 'r' root, 'f' fifth, 'o' octave, '-' hold, '.' rest. */
  bass: string;
  /** How loud the bass is (default 0.9). */
  bassVel?: number;
  drums: { kick: string; snare: string; hat: string; fill: string; dum?: string; tek?: string };
  /** The fill closes every this many bars (default 8). */
  fillEvery?: number;
  arp: boolean;
  leadOctave: number;
  /** Lead notes per bar (density), for a generated lead. */
  leadDensity: number;
  /** A written lead instead: one bar per chord, as notes like `F#5:2` (16ths) or `r:4`. */
  melody?: string[];
  /** Chord stabs (all three chord tones) on the steps marked 'x', e.g. the off-beats. */
  comp?: string;
  /** A written acid line, one bar per chord, like `melody`. */
  acid?: string[];
  leadVoice?: LeadVoice;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** Note names for chord roots in authoring: C4 = 60. */
const N = { C: 48, D: 50, Eb: 51, E: 52, F: 53, 'F#': 54, G: 55, A: 57, Bb: 58, B: 59 } as const;

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** One bar of a written melody: `A5:2 F#5:2 r:4 …` (note, then length in 16ths) → notes. */
export function parseBar(bar: string): { at: number; midi: number | null; len: number }[] {
  const out: { at: number; midi: number | null; len: number }[] = [];
  let at = 0;
  for (const tok of bar.trim().split(/\s+/)) {
    const m = /^(?:(r)|([A-G])([#b]?)(\d)):(\d+)$/.exec(tok);
    if (!m) throw new Error(`bad note "${tok}"`);
    const len = Number(m[5]);
    const midi = m[1]
      ? null
      : 12 * (Number(m[4]) + 1) + PITCH[m[2]] + (m[3] === '#' ? 1 : m[3] === 'b' ? -1 : 0);
    out.push({ at, midi, len });
    at += len;
  }
  if (at !== STEPS_PER_BAR) throw new Error(`bar "${bar}" is ${at} steps long`);
  return out;
}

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
  if (spec.melody && spec.melody.length !== bars)
    throw new Error(`${spec.id}: ${spec.melody.length} melody bars for ${bars} chords`);
  if (spec.acid && spec.acid.length !== bars)
    throw new Error(`${spec.id}: ${spec.acid.length} acid bars for ${bars} chords`);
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
    const every = spec.fillEvery ?? 8;
    const lastOfSection = bar % every === every - 1;

    // Bass.
    for (let s = 0; s < 16; s++) {
      const c = spec.bass[s];
      // '.' is a rest; '-' holds the note before it (counted into that note's length).
      if (!c || c === '.' || c === '-') continue;
      const m = c === 'r' ? tones[0] - 12 : c === 'f' ? tones[2] - 12 : tones[0];
      let len = 1;
      while (s + len < 16 && spec.bass[s + len] === '-') len++;
      push(base + s, { inst: 'bass', midi: m, len: Math.max(1, len), vel: spec.bassVel ?? 0.9 });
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

    // Chord stabs, voiced round middle C.
    if (spec.comp) {
      for (let s = 0; s < 16; s++) {
        if (spec.comp[s] !== 'x') continue;
        for (const tone of tones) {
          push(base + s, { inst: 'arp', midi: tone + 12, len: 2, vel: s % 4 === 2 ? 0.9 : 0.6 });
        }
      }
    }

    if (spec.acid) {
      for (const n of parseBar(spec.acid[bar])) {
        if (n.midi === null) continue;
        // Accents off the beat, where the kick leaves room.
        push(base + n.at, {
          inst: 'acid',
          midi: n.midi,
          len: n.len,
          vel: n.at % 4 === 3 ? 1 : n.at % 4 === 0 ? 0.6 : 0.75,
        });
      }
    }

    // Lead: a written melody, or a phrase from the motif.
    if (spec.melody) {
      for (const n of parseBar(spec.melody[bar])) {
        if (n.midi === null) continue;
        push(base + n.at, {
          inst: 'lead',
          midi: n.midi,
          len: n.len,
          vel: n.at % 4 === 0 ? 0.9 : 0.75,
        });
      }
    }
    const motif = spec.melody ? [] : bar < bars / 2 ? motifA : motifB;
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
    for (const inst of ['kick', 'snare', 'hat', 'dum', 'tek'] as const) {
      const p = pattern[inst] ?? '';
      for (let s = 0; s < 16; s++) {
        if (p[s] === 'x') push(base + s, { inst, midi: 0, len: 1, vel: 1 });
        else if (p[s] === 'o') push(base + s, { inst, midi: 0, len: 1, vel: 0.55 });
      }
    }
  }
  return { id: spec.id, bpm: spec.bpm, steps, events, leadVoice: spec.leadVoice ?? 'square' };
}

/** Songs of the same tempo played one after another as one. */
function medley(parts: Song[]): Song {
  return {
    ...parts[0],
    steps: parts.reduce((n, p) => n + p.steps, 0),
    events: parts.flatMap((p) => p.events),
  };
}

const C = (n: keyof typeof N, q: 'maj' | 'min' = 'maj'): Chord => [N[n], q];

/**
 * Neukölln, 130 bpm: four bars of techno, four bars of Arabic rhythm, and so on in turn (32 bars,
 * 59 s), all in E hijaz (E F G♯ A B C D), until the last part plays both at once.
 */
function neukoelln(): Song {
  const part = (p: Pick<SongSpec, 'chords' | 'bass' | 'drums'> & Partial<SongSpec>): Song =>
    build({
      id: 'neukoelln',
      bpm: 130,
      seed: 1360,
      key: 4,
      scale: [0, 1, 4, 5, 7, 8, 10],
      arp: false,
      leadOctave: 5,
      leadDensity: 0,
      melody: p.chords.map(() => 'r:16'),
      fillEvery: 4,
      leadVoice: 'fiddle',
      ...p,
    });
  const home = [C('E'), C('E'), C('F'), C('E')];
  const club = {
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: 'o.xoo.xoo.xoo.xo',
    fill: '....x..x....x.xx',
  };
  // The goblet drum's two best known rhythms, with light strokes in between, and a tambourine.
  const quiet = { kick: '', snare: '', hat: 'o.o.x.o.o.o.x.o.', fill: '............o.ox' };
  const maqsum = { ...quiet, dum: 'x.......x.......', tek: '..x.o.x...o.x.oo' };
  const saidi = { ...quiet, dum: 'x.....x.x.......', tek: '..x.o.....o.x.oo' };
  const offbeat = '..r...r...r...r.';
  const drone = { bass: 'r-----r-r---..f-', bassVel: 0.5 };
  const acid = [
    'E2:1 E2:1 E3:1 E2:1 F2:1 E2:1 G#2:1 E2:1 r:1 E2:1 D3:1 E2:1 F3:1 E3:1 D3:1 B2:1',
    'E2:1 E2:1 E3:1 E2:1 F2:1 E2:1 G#2:1 A2:1 r:1 G#2:1 F2:1 E2:1 D3:1 E3:1 F3:1 E3:1',
    'F2:1 F2:1 F3:1 F2:1 G#2:1 F2:1 A2:1 F2:1 r:1 F2:1 C3:1 F2:1 G#3:1 F3:1 E3:1 C3:1',
    'E2:1 E2:1 E3:1 E2:1 G#2:1 E2:1 B2:1 E2:1 r:1 D3:1 C3:1 B2:1 A2:1 G#2:1 F2:1 E2:1',
  ];
  const high = [
    'E3:1 E2:1 G#3:1 E2:1 F3:1 E2:1 E3:1 B2:1 r:1 E2:1 A3:1 G#3:1 F3:1 E3:1 F3:1 D3:1',
    'E3:1 E2:1 B3:1 E2:1 A3:1 E2:1 G#3:1 F3:1 r:1 E2:1 G#3:1 E2:1 F3:1 E3:1 D3:1 B2:1',
    'F3:1 F2:1 C4:1 F2:1 B3:1 F2:1 A3:1 G#3:1 r:1 F2:1 A3:1 F2:1 G#3:1 F3:1 E3:1 C3:1',
    'E3:1 E2:1 B3:1 E2:1 G#3:1 E2:1 F3:1 E3:1 r:1 D3:1 E3:1 F3:1 G#3:1 A3:1 B3:1 D4:1',
  ];
  return medley([
    part({ chords: home, bass: offbeat, drums: club, acid }),
    part({
      chords: home,
      ...drone,
      drums: maqsum,
      melody: [
        'E5:3 F5:1 G#5:2 F5:2 E5:4 r:2 B4:2',
        'E5:2 F5:2 G#5:2 A5:2 G#5:1 A5:1 G#5:1 F5:1 E5:4',
        'F5:3 G#5:1 A5:2 G#5:2 F5:4 r:2 C5:2',
        'E5:2 D5:2 C5:2 B4:2 E5:6 r:2',
      ],
    }),
    part({ chords: home, bass: offbeat, drums: club, acid: high }),
    part({
      chords: [C('D', 'min'), C('A', 'min'), C('F'), C('E')],
      ...drone,
      drums: saidi,
      melody: [
        'D5:3 E5:1 F5:2 E5:2 D5:4 r:2 A4:2',
        'C5:2 D5:2 E5:2 C5:2 A4:6 r:2',
        'F5:2 E5:2 F5:2 G#5:2 A5:1 B5:1 A5:1 G#5:1 F5:4',
        'E5:3 F5:1 E5:2 D5:2 B4:4 r:4',
      ],
    }),
    // The club again, with stabs on the chords.
    part({ chords: home, bass: offbeat, drums: club, acid, comp: '...x..x....x..x.' }),
    part({
      chords: [C('A', 'min'), C('D', 'min'), C('F'), C('E')],
      ...drone,
      drums: maqsum,
      melody: [
        'A5:3 A5:3 B5:2 C6:3 B5:3 A5:2',
        'D6:3 C6:3 A5:2 F5:4 r:4',
        'C6:3 C6:3 A5:2 F5:3 G#5:3 A5:2',
        'B5:4 G#5:2 A5:1 G#5:1 E5:4 r:4',
      ],
    }),
    // The goblet drum slips in under the kick…
    part({ chords: home, bass: offbeat, drums: { ...club, tek: maqsum.tek }, acid: high }),
    // …and both play together to the end.
    part({
      chords: [C('A', 'min'), C('D', 'min'), C('F'), C('E')],
      bass: offbeat,
      drums: { ...club, dum: saidi.dum, tek: saidi.tek },
      melody: [
        'A5:3 A5:3 B5:2 C6:3 D6:3 E6:2',
        'F6:3 E6:3 D6:2 A5:4 r:4',
        'C6:2 B5:2 A5:2 G#5:2 A5:2 G#5:2 F5:4',
        'G#5:2 A5:2 B5:4 E5:4 r:4',
      ],
    }),
  ]);
}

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
  // Highland-folk dance for Żywiec: 144 bpm, 24 bars (40 s), in D with the raised 4th (G♯,
  // Lydian) of Beskid highland fiddling. Bass on the beats, chords on the off-beats; the
  // fiddle plays a written tune (A, B, then A again, its last bar leading back to the top).
  zywiec: build({
    id: 'zywiec',
    bpm: 144,
    seed: 41,
    key: 2,
    scale: [0, 2, 4, 6, 7, 9, 11],
    chords: [
      ...[C('D'), C('E'), C('D'), C('A'), C('D'), C('E'), C('A'), C('D')],
      ...[C('B', 'min'), C('E'), C('A'), C('D'), C('B', 'min'), C('E'), C('A'), C('A')],
      ...[C('D'), C('E'), C('D'), C('A'), C('D'), C('E'), C('A'), C('D')],
    ],
    melody: [
      // A
      'A5:2 F#5:2 A5:2 F#5:2 D6:4 A5:4',
      'G#5:2 B5:2 G#5:2 E5:2 G#5:1 A5:1 G#5:2 F#5:4',
      'F#5:2 A5:2 D6:2 C#6:2 B5:2 A5:2 G#5:2 A5:2',
      'E5:4 C#5:2 E5:2 A5:6 r:2',
      'A5:2 F#5:2 A5:2 F#5:2 D6:2 E6:2 D6:4',
      'B5:2 G#5:2 E5:2 G#5:2 B5:2 C#6:2 B5:2 G#5:2',
      'A5:2 G#5:2 F#5:2 E5:2 C#5:2 E5:2 G#5:2 B5:2',
      'A5:2 F#5:2 E5:2 F#5:2 D5:6 r:2',
      // B
      'F#5:2 F#5:2 B5:4 A5:2 G#5:2 F#5:4',
      'E5:2 G#5:2 B5:2 E6:2 D6:2 B5:2 G#5:4',
      'A5:2 C#6:2 E6:4 C#6:2 A5:2 E5:4',
      'F#5:2 G#5:2 A5:2 B5:2 A5:2 G#5:2 F#5:4',
      'D6:2 C#6:2 B5:2 F#5:2 D6:2 C#6:2 B5:4',
      'G#5:1 A5:1 G#5:2 E5:2 G#5:2 B5:4 G#5:4',
      'C#6:2 B5:2 A5:2 G#5:2 A5:4 E5:4',
      'A5:2 B5:2 C#6:2 E6:2 A5:8',
      // A again, with a new ending
      'A5:2 F#5:2 A5:2 F#5:2 D6:4 A5:4',
      'G#5:2 B5:2 G#5:2 E5:2 G#5:1 A5:1 G#5:2 F#5:4',
      'F#5:2 A5:2 D6:2 C#6:2 B5:2 A5:2 G#5:2 A5:2',
      'E5:2 A5:2 C#6:2 E6:2 C#6:4 A5:4',
      'D6:2 A5:2 F#5:2 A5:2 D6:2 E6:2 F#6:4',
      'E6:2 D6:2 B5:2 G#5:2 E5:2 G#5:2 B5:4',
      'A5:2 G#5:2 A5:2 B5:2 C#6:2 B5:2 A5:2 G#5:2',
      'F#5:4 D5:4 D5:2 F#5:2 A5:2 G#5:2',
    ],
    bass: 'r-..f-..r-..f-..',
    comp: '..x...x...x...x.',
    drums: {
      kick: 'x...o...x...o...',
      snare: '....o.......o...',
      hat: '..o...o...o...o.',
      fill: '....o.......x.xx',
    },
    arp: false,
    leadOctave: 5,
    leadDensity: 0,
    leadVoice: 'fiddle',
  }),
  // A shanty for the Baltic: a fiddle over a stamping beat, 126 bpm, 24 bars (45.7 s). It sets
  // out in F major on a fine day, turns to D minor when the storm comes, and sails home again.
  baltic: build({
    id: 'baltic',
    bpm: 126,
    seed: 2004,
    key: 5,
    scale: MAJOR,
    chords: [
      ...[C('F'), C('Bb'), C('C'), C('F'), C('D', 'min'), C('Bb'), C('C'), C('C')],
      ...[
        C('D', 'min'),
        C('C'),
        C('D', 'min'),
        C('A', 'min'),
        C('Bb'),
        C('C'),
        C('D', 'min'),
        C('C'),
      ],
      ...[C('F'), C('Bb'), C('C'), C('F'), C('Bb'), C('F'), C('C'), C('F')],
    ],
    melody: [
      // Casting off.
      'C5:3 F5:3 F5:2 G5:3 A5:3 F5:2',
      'A#5:4 A5:2 G5:2 F5:4 D5:4',
      'E5:3 G5:3 G5:2 A5:3 A#5:3 G5:2',
      'A5:6 F5:2 C5:4 r:4',
      'D5:3 F5:3 F5:2 A5:3 D6:3 A5:2',
      'A#5:3 A5:3 G5:2 F5:4 D5:4',
      'E5:2 F5:2 G5:2 A5:2 A#5:3 A5:3 G5:2',
      'C6:6 G5:2 E5:4 r:4',
      // The wind gets up.
      'D6:3 D6:3 C6:2 A5:3 F5:3 D5:2',
      'E5:3 G5:3 C6:2 G5:4 E5:4',
      'D6:3 D6:3 E6:2 F6:3 E6:3 D6:2',
      'C6:3 A5:3 E5:2 A5:6 r:2',
      'A#5:2 r:2 A#5:2 C6:2 D6:3 C6:3 A#5:2',
      'C6:2 r:2 C6:2 D6:2 E6:3 D6:3 C6:2',
      'F6:3 E6:3 D6:2 A5:2 F5:2 D5:4',
      'E5:2 F5:2 G5:2 A5:2 A#5:2 G5:2 E5:4',
      // And home.
      'C5:3 F5:3 F5:2 G5:3 A5:3 F5:2',
      'A#5:4 D6:2 A#5:2 F5:4 A#5:4',
      'C6:3 C6:3 A#5:2 G5:3 E5:3 G5:2',
      'A5:3 C6:3 A5:2 F5:6 r:2',
      'D6:3 D6:3 C6:2 A#5:3 F5:3 D5:2',
      'C6:3 A5:3 F5:2 A5:4 C6:4',
      'A#5:2 A5:2 G5:2 F5:2 E5:3 G5:3 E5:2',
      'F5:3 C5:3 F5:2 F5:4 r:4',
    ],
    bass: 'r--.f-r-r--.f-o-',
    bassVel: 0.85,
    comp: '....x..x....x..x',
    drums: {
      kick: 'x..x....x..x....',
      snare: '....x.......x...',
      hat: 'o.o.x.o.o.o.x.oo',
      fill: 'x...x...x.x.xxxx',
    },
    arp: false,
    leadOctave: 5,
    leadDensity: 0,
    leadVoice: 'fiddle',
  }),
  // A Maltese day out: a quick tune over an oom-pah of a village band, in A minor with the raised
  // seventh and flat second of the islands' old songs; in the middle the festa comes by in C
  // major. 138 bpm, 24 bars (41.7 s).
  malta: build({
    id: 'malta',
    bpm: 138,
    seed: 2017,
    key: 9,
    scale: MINOR,
    chords: [
      ...[C('A', 'min'), C('A', 'min'), C('D', 'min'), C('A', 'min')],
      ...[C('F'), C('G'), C('E'), C('A', 'min')],
      ...[C('C'), C('G'), C('A', 'min'), C('F'), C('C'), C('G'), C('F'), C('C')],
      ...[C('A', 'min'), C('Bb'), C('A', 'min'), C('E')],
      ...[C('D', 'min'), C('A', 'min'), C('E'), C('A', 'min')],
    ],
    melody: [
      // The boats go out.
      'A5:2 A5:1 B5:1 C6:2 B5:2 A5:2 G#5:2 A5:4',
      'E5:2 E5:1 F5:1 G#5:2 A5:2 B5:2 C6:2 E6:4',
      'F6:2 E6:2 D6:2 C6:2 D6:3 A5:3 D6:2',
      'C6:2 B5:2 A5:2 E5:2 A5:6 r:2',
      'A5:2 C6:2 F6:2 E6:2 D6:2 C6:2 A5:4',
      'B5:2 D6:2 G6:2 F6:2 E6:2 D6:2 B5:4',
      'G#5:2 B5:2 E6:2 D6:2 C6:2 B5:2 G#5:4',
      'A5:3 C6:3 E5:2 A5:6 r:2',
      // The festa.
      'E6:3 E6:1 G6:4 E6:2 C6:2 G5:4',
      'D6:3 D6:1 G6:4 D6:2 B5:2 G5:4',
      'C6:2 D6:2 E6:4 A5:2 B5:2 C6:4',
      'F6:3 E6:1 D6:2 C6:2 A5:4 F5:4',
      'G5:2 C6:2 E6:4 G6:3 E6:1 C6:4',
      'D6:2 E6:2 F6:2 D6:2 B5:4 G5:4',
      'A5:2 C6:2 F6:4 E6:2 D6:2 A5:4',
      'C6:6 G5:2 C6:4 r:4',
      // Evening on the harbour.
      'E6:4 D6:2 C6:2 B5:2 C6:2 A5:4',
      'A#5:2 D6:2 F6:4 D6:2 A#5:2 F5:4',
      'E5:2 A5:2 C6:4 B5:2 A5:2 E5:4',
      'E6:3 D6:3 B5:2 G#5:4 E5:4',
      'F5:2 A5:2 D6:4 F6:2 E6:2 D6:4',
      'E6:2 C6:2 A5:4 C6:2 B5:2 A5:4',
      'G#5:2 A5:2 B5:2 C6:2 D6:2 B5:2 G#5:4',
      'A5:3 E5:3 G#5:2 A5:4 r:4',
    ],
    bass: 'r---f---r---f-o-',
    bassVel: 0.85,
    comp: '..x...x...x...x.',
    drums: {
      kick: 'x.......x.......',
      snare: '....o.......o.o.',
      hat: '..x...x...x...x.',
      fill: '....x.x.x.xxx.x.',
    },
    arp: false,
    leadOctave: 5,
    leadDensity: 0,
    leadVoice: 'fiddle',
  }),
  // Under water: a calypso with an off-beat, in D; down in the trench it turns to the minor and
  // the tune sinks, on the whale's back it soars. 126 bpm, 24 bars (45.7 s).
  reef: build({
    id: 'reef',
    bpm: 126,
    seed: 1758,
    key: 2,
    scale: MAJOR,
    chords: [
      // The reef.
      ...[C('D'), C('G'), C('A'), C('D')],
      ...[C('D'), C('G'), C('A'), C('D')],
      // Down, and deeper.
      ...[C('B', 'min'), C('F#', 'min'), C('G'), C('A')],
      ...[C('B', 'min'), C('F#', 'min'), C('E', 'min'), C('A')],
      // On the whale, and up again.
      ...[C('G'), C('D'), C('E', 'min'), C('A')],
      ...[C('G'), C('A'), C('D'), C('A')],
    ],
    melody: [
      'F#5:3 A5:3 F#5:2 D5:3 F#5:3 A5:2',
      'B5:3 A5:3 G5:2 B5:4 r:4',
      'E5:3 G5:3 E5:2 C#5:3 E5:3 G5:2',
      'F#5:3 E5:3 D5:2 F#5:4 r:4',
      'F#5:3 A5:3 F#5:2 D5:3 F#5:3 A5:2',
      'B5:3 D6:3 B5:2 G5:4 r:2 B5:2',
      'A5:3 G5:3 E5:2 C#5:3 E5:3 C#5:2',
      'D5:6 r:2 D5:2 E5:2 F#5:4',
      'F#5:6 D5:2 B4:8',
      'E5:2 F#5:2 A5:4 C#5:8',
      'D5:6 B4:2 G4:4 B4:4',
      'C#5:4 E5:4 A5:4 G5:4',
      'F#5:6 D5:2 B4:4 D5:4',
      'C#5:4 F#5:4 A5:8',
      'G5:4 F#5:2 E5:2 B4:4 E5:4',
      'E5:2 F#5:2 G5:2 A5:2 C#6:4 A5:4',
      'B5:8 D6:4 B5:4',
      'A5:8 F#5:4 A5:4',
      'G5:6 B5:2 E6:4 D6:4',
      'C#6:8 A5:4 r:4',
      'B5:3 D6:3 B5:2 G5:3 B5:3 D6:2',
      'C#6:3 A5:3 E5:2 A5:3 C#6:3 E6:2',
      'D6:3 A5:3 F#5:2 D5:3 F#5:3 A5:2',
      'E5:2 A5:2 G5:2 E5:2 C#5:4 r:4',
    ],
    bass: 'r--r--o-r--f--o-',
    bassVel: 0.85,
    comp: '..x...x...x...x.',
    drums: {
      kick: 'x.......x.......',
      snare: '...x..x....x..x.',
      hat: 'x.o.x.o.x.o.x.o.',
      fill: '...x..x.x.xxx.xx',
      dum: 'x.....x.........',
      tek: '..o.x...o.x...oo',
    },
    arp: false,
    leadOctave: 5,
    leadDensity: 0,
  }),
  // A walk through the gallery, at a run: the theme of the Promenade from Mussorgsky's "Pictures at
  // an Exhibition" (1874), whose eleven beats get a twelfth here to go round in fours; the
  // passages between are new, in its manner. 132 bpm, 24 bars (43.6 s).
  paintings: build({
    id: 'paintings',
    bpm: 132,
    seed: 1874,
    key: 10,
    scale: MAJOR,
    chords: [
      ...[C('Bb'), C('Bb'), C('F')],
      ...[C('G', 'min'), C('Bb'), C('F')],
      // Before the pictures.
      ...[C('G', 'min'), C('D', 'min'), C('Eb'), C('F'), C('G', 'min'), C('F')],
      // The theme again, higher.
      ...[C('Bb'), C('G', 'min'), C('F')],
      ...[C('Eb'), C('Bb'), C('F')],
      // Night in the gallery, and out through the great gate.
      ...[C('G', 'min'), C('Eb'), C('C', 'min'), C('F'), C('Bb'), C('F')],
    ],
    melody: [
      'G5:4 F5:4 Bb5:4 C6:2 F6:2',
      'D6:4 C6:2 F6:2 D6:4 Bb5:4',
      'C6:4 G5:4 F5:6 r:2',
      'G5:4 F5:4 Bb5:4 C6:2 F6:2',
      'D6:4 C6:2 F6:2 D6:4 Bb5:4',
      'C6:4 G5:2 A5:2 F5:6 r:2',
      'D5:2 G5:2 Bb5:2 A5:2 G5:4 D5:4',
      'F5:2 A5:2 D6:4 C6:2 A5:2 F5:4',
      'G5:2 Bb5:2 D#6:4 D6:2 C6:2 Bb5:4',
      'A5:2 C6:2 F6:4 D#6:2 C6:2 A5:4',
      'Bb5:2 A5:2 G5:2 A5:2 Bb5:2 C6:2 D6:4',
      'C6:4 A5:4 F5:6 r:2',
      'G5:2 G5:2 F5:4 Bb5:4 C6:2 F6:2',
      'D6:4 C6:2 F6:2 D6:4 Bb5:4',
      'C6:4 G5:4 F5:2 G5:2 A5:4',
      'Bb5:4 G5:4 D#6:4 D6:2 C6:2',
      'D6:4 F6:4 D6:2 C6:2 Bb5:4',
      'C6:4 A5:2 G5:2 F5:6 r:2',
      'D6:3 Bb5:3 G5:2 D6:3 Bb5:3 G5:2',
      'D#6:3 Bb5:3 G5:2 D#6:3 Bb5:3 G5:2',
      'D#6:2 D6:2 C6:4 G5:2 C6:2 D#6:4',
      'C6:2 D6:2 D#6:2 C6:2 A5:4 F5:4',
      'Bb5:4 D6:4 F6:4 D6:4',
      'C6:2 D6:2 C6:2 A5:2 F5:6 r:2',
    ],
    bass: 'r---r-f-r---o-f-',
    bassVel: 0.8,
    comp: 'x...x...x...x...',
    drums: {
      kick: 'x.....x.x.......',
      snare: '....x.......x...',
      hat: 'x.x.x.x.x.x.x.x.',
      fill: '....x.x.x.x.xxxx',
    },
    arp: false,
    leadOctave: 5,
    leadDensity: 0,
    leadVoice: 'fiddle',
  }),
  // A pigeon's strut across the square: an oompah bass, off-beat chords and a cooing tune, whose
  // hook is the collared dove's own call (short, LONG, short). 112 bpm, 24 bars (51 s).
  pigeons: build({
    id: 'pigeons',
    bpm: 112,
    seed: 3131,
    key: 5,
    scale: MAJOR,
    chords: [
      ...[C('F'), C('F'), C('C'), C('C'), C('G', 'min'), C('C'), C('F'), C('C')],
      ...[C('Bb'), C('F'), C('G', 'min'), C('D', 'min'), C('Bb'), C('F'), C('G'), C('C')],
      ...[C('F'), C('F'), C('C'), C('C'), C('G', 'min'), C('C'), C('F'), C('F')],
    ],
    melody: [
      // Coo-COOO-coo, and a few quick steps.
      'A5:2 C6:5 A5:2 r:7',
      'F5:1 r:1 G5:1 r:1 A5:1 r:1 F5:1 r:1 C5:3 r:5',
      'G5:2 A#5:5 G5:2 r:7',
      'E5:1 r:1 F5:1 r:1 G5:1 r:1 E5:1 r:1 C5:3 r:5',
      'D5:2 G5:5 D5:2 r:3 F5:2 G5:2',
      'A5:1 r:1 G5:1 r:1 F5:1 r:1 E5:1 r:1 G5:3 r:1 E5:3 r:1',
      'F5:2 A5:5 C6:2 r:3 A5:2 F5:2',
      'G5:3 r:1 E5:3 r:1 C5:3 r:5',
      // Off it flies.
      'D6:4 C6:2 A#5:2 F5:4 A#5:4',
      'C6:4 A5:2 F5:2 A5:6 r:2',
      'A#5:4 A5:2 G5:2 D5:4 G5:4',
      'A5:4 G5:2 F5:2 D5:6 r:2',
      'D6:4 C6:2 A#5:2 F5:4 A#5:4',
      'C6:4 D6:2 C6:2 A5:6 r:2',
      'B5:3 A5:3 G5:2 B5:3 D6:3 B5:2',
      'C6:2 r:2 G5:2 r:2 E5:2 r:2 C5:2 r:2',
      // Down again, among the crumbs.
      'A5:2 C6:5 A5:2 r:3 C6:1 r:1 C6:1 r:1',
      'F5:1 r:1 G5:1 r:1 A5:1 r:1 F5:1 r:1 C5:3 r:5',
      'G5:2 A#5:5 G5:2 r:3 A#5:1 r:1 A#5:1 r:1',
      'E5:1 r:1 F5:1 r:1 G5:1 r:1 E5:1 r:1 C5:3 r:5',
      'D5:2 G5:5 A#5:2 r:3 A5:2 G5:2',
      'E5:1 r:1 G5:1 r:1 A#5:1 r:1 G5:1 r:1 C6:3 r:1 E5:3 r:1',
      'F5:2 A5:5 F5:2 r:3 C5:2 E5:2',
      'F5:2 r:2 C5:2 r:2 F5:4 r:4',
    ],
    bass: 'r-r-f-..o-o-f-r-',
    bassVel: 0.8,
    comp: '..x...x...x...x.',
    drums: {
      kick: 'x.......x.......',
      snare: '....x.......x..o',
      hat: 'x.o.x.o.x.o.x.oo',
      fill: '....x.x.....x.xx',
    },
    arp: true,
    leadOctave: 5,
    leadDensity: 0,
  }),
  // Fresh spring synth-pop for Kielce: 124 bpm, 24 bars (46.5 s), in A major. Four on the
  // floor, bouncing octave bass, bright 16th-note arps, and a written hook: verse (the hook
  // over I–V–vi–IV), a higher, bouncier chorus, then the verse again, its last bar running
  // down into the top of the loop.
  kielce: build({
    id: 'kielce',
    bpm: 124,
    seed: 2505,
    key: 9,
    scale: MAJOR,
    chords: [
      ...[C('A'), C('E'), C('F#', 'min'), C('D'), C('A'), C('E'), C('D'), C('E')],
      ...[C('D'), C('A'), C('E'), C('F#', 'min'), C('D'), C('A'), C('E'), C('E')],
      ...[C('A'), C('E'), C('F#', 'min'), C('D'), C('A'), C('E'), C('D'), C('E')],
    ],
    melody: [
      // Verse: the hook.
      'E5:2 C#5:2 E5:3 F#5:3 E5:2 C#5:2 B4:2',
      'B4:2 G#4:2 B4:3 C#5:3 B4:4 r:2',
      'C#5:2 A4:2 C#5:3 E5:3 F#5:4 r:2',
      'F#5:2 E5:2 D5:2 C#5:2 D5:4 A4:4',
      'E5:2 C#5:2 E5:3 F#5:3 E5:2 C#5:2 B4:2',
      'B4:2 G#4:2 B4:3 E5:3 G#5:4 r:2',
      'A5:2 F#5:2 D5:2 F#5:2 A5:3 F#5:3 E5:2',
      'E5:4 B4:2 G#4:2 E4:6 r:2',
      // Chorus.
      'A5:3 A5:3 F#5:2 A5:3 B5:3 A5:2',
      'C#6:3 B5:3 A5:2 E5:4 r:4',
      'B5:3 B5:3 G#5:2 B5:3 C#6:3 B5:2',
      'A5:3 G#5:3 F#5:2 C#5:4 r:4',
      'A5:3 A5:3 F#5:2 A5:3 B5:3 A5:2',
      'C#6:3 E6:3 C#6:2 A5:4 B5:4',
      'G#5:3 A5:3 B5:2 G#5:4 E5:4',
      'B5:4 G#5:2 E5:2 B4:4 r:4',
      // Verse again, with a new ending.
      'E5:2 C#5:2 E5:3 F#5:3 E5:2 C#5:2 B4:2',
      'B4:2 G#4:2 B4:3 C#5:3 B4:4 r:2',
      'C#5:2 A4:2 C#5:3 E5:3 F#5:4 r:2',
      'F#5:2 E5:2 D5:2 C#5:2 D5:4 A4:4',
      'E5:2 C#5:2 E5:3 A5:3 G#5:2 F#5:2 E5:2',
      'D5:2 E5:2 F#5:2 G#5:2 B5:4 G#5:4',
      'A5:2 F#5:2 D5:2 F#5:2 A5:3 B5:3 A5:2',
      'G#5:2 F#5:2 E5:2 D5:2 C#5:2 B4:2 G#4:2 B4:2',
    ],
    bass: 'r.o.r.o.r.o.r.o.',
    drums: {
      kick: 'x...x...x...x...',
      snare: '....x.......x...',
      hat: '..x...x...x...xo',
      fill: '....x.......x.xx',
    },
    arp: true,
    leadOctave: 5,
    leadDensity: 0,
  }),
  neukoelln: neukoelln(),
};
