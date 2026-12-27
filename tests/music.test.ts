// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { AudioEngine } from '../src/audio/engine';
import { CROSSFADE, LOOKAHEAD, MusicPlayer, VIBRATO } from '../src/audio/music';
import {
  parseBar,
  SONGS,
  songLength,
  stepDuration,
  STEPS_PER_BAR,
  trackSong,
  type SongId,
} from '../src/audio/songs';
import { TRACK_IDS } from '../src/tracks/types';
import type { FakeGain, FakeOscillator } from './helpers/fake-audio';
import { reloadSettings } from '../src/settings';
import { fakeFactory, type FakeAudioContext } from './helpers/fake-audio';

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
});

const IDS: SongId[] = [
  'menu',
  'coastal',
  'neon',
  'zywiec',
  'kielce',
  'neukoelln',
  'pigeons',
  'baltic',
  'malta',
  'paintings',
  'reef',
];
/** Nodes started per note, by instrument (see Playback.play). */
const NODES = {
  ...{ bass: 2, lead: 1, arp: 1, acid: 1 },
  ...{ kick: 1, snare: 2, hat: 1, dum: 1, tek: 2 },
} as const;
const DRUMS = ['kick', 'snare', 'hat', 'dum', 'tek'];

async function setup() {
  const { ctx, factory } = fakeFactory();
  const a = new AudioEngine(factory);
  a.log = [];
  a.unlock();
  await Promise.resolve();
  return { a, ctx, music: new MusicPlayer(a) };
}

/** Advance the fake clock in scheduler ticks. */
function run(ctx: FakeAudioContext, music: MusicPlayer, seconds: number) {
  const end = ctx.currentTime + seconds;
  while (ctx.currentTime < end) {
    ctx.currentTime += 0.025;
    music.tick();
  }
}

describe('songs', () => {
  for (const id of IDS) {
    it(`${id}: a 30–60 s loop of whole bars with bass, lead and drums`, () => {
      const s = SONGS[id];
      expect(songLength(s)).toBeGreaterThanOrEqual(30);
      expect(songLength(s)).toBeLessThanOrEqual(60);
      expect(s.steps % STEPS_PER_BAR).toBe(0);
      const insts = new Set(s.events.flat().map((e) => e.inst));
      for (const i of ['bass', 'lead', 'kick', 'snare', 'hat']) expect(insts).toContain(i);
      for (const e of s.events.flat()) {
        expect(e.len).toBeGreaterThanOrEqual(1);
        if (!DRUMS.includes(e.inst)) {
          expect(e.midi).toBeGreaterThanOrEqual(24);
          expect(e.midi).toBeLessThanOrEqual(96);
        }
      }
    });
  }

  it('songs differ from each other', () => {
    const lead = (id: SongId) =>
      SONGS[id].events
        .flat()
        .filter((e) => e.inst === 'lead')
        .map((e) => e.midi)
        .join(',');
    expect(lead('menu')).not.toBe(lead('coastal'));
    expect(lead('coastal')).not.toBe(lead('neon'));
    expect(lead('zywiec')).not.toBe(lead('coastal'));
    expect(lead('zywiec')).not.toBe(lead('neon'));
    expect(lead('kielce')).not.toBe(lead('zywiec'));
    expect(lead('kielce')).not.toBe(lead('coastal'));
    expect(lead('neukoelln')).not.toBe(lead('neon'));
    expect(lead('neukoelln')).not.toBe(lead('kielce'));
  });

  it("a '-' in a bass line holds the note before it, rather than playing another", () => {
    // Menu bass: 'r-..f-..r-..o-f-' → four notes a bar, each two steps long.
    const bar = SONGS.menu.events.slice(0, STEPS_PER_BAR);
    const bass = bar.flatMap((evs, step) =>
      evs.filter((e) => e.inst === 'bass').map((e) => [step, e.len]),
    );
    expect(bass).toEqual([
      [0, 2],
      [4, 2],
      [8, 2],
      [12, 2],
      [14, 2],
    ]);
  });

  it('every track races to its own song (the true-scale towns share their song)', () => {
    for (const id of TRACK_IDS) expect(trackSong(id)).toBe(id.replace(/-(real|hd)$/, ''));
  });

  it('reads written bars: notes in 16ths, rests, sharps and flats', () => {
    expect(parseBar('A4:4 C#5:2 Bb4:2 r:4 C4:4')).toEqual([
      { at: 0, midi: 69, len: 4 },
      { at: 4, midi: 73, len: 2 },
      { at: 6, midi: 70, len: 2 },
      { at: 8, midi: null, len: 4 },
      { at: 12, midi: 60, len: 4 },
    ]);
    expect(() => parseBar('A4:4 B4:4')).toThrow(/8 steps/);
    expect(() => parseBar('H4:16')).toThrow(/bad note/);
  });
});

describe('Kielce spring synth-pop', () => {
  const song = SONGS.kielce;
  const of = (inst: string) => (step: number) => song.events[step].filter((e) => e.inst === inst);
  const bars = song.steps / STEPS_PER_BAR;

  it('is upbeat (120–130 bpm) and major: every lead note is in A major', () => {
    expect(song.bpm).toBeGreaterThanOrEqual(120);
    expect(song.bpm).toBeLessThanOrEqual(130);
    const A_MAJOR = [9, 11, 1, 2, 4, 6, 8];
    for (const e of song.events.flat().filter((e) => e.inst === 'lead'))
      expect(A_MAJOR).toContain(e.midi % 12);
    // Not a folk tune on a fiddle: a plain synth lead.
    expect(song.leadVoice).toBe('square');
  });

  it('has a four-on-the-floor kick, and bright arps in every bar', () => {
    for (let step = 0; step < song.steps; step++) {
      expect(of('kick')(step).length, `kick at ${step}`).toBe(step % 4 === 0 ? 1 : 0);
    }
    for (let bar = 0; bar < bars; bar++) {
      const arps = Array.from({ length: STEPS_PER_BAR }, (_, s) => of('arp')(bar * 16 + s).length);
      expect(arps.filter((n) => n > 0).length).toBeGreaterThanOrEqual(12);
    }
  });

  it('its hook comes back: the verse returns after the chorus', () => {
    const leadBar = (bar: number) =>
      Array.from({ length: STEPS_PER_BAR }, (_, s) =>
        of('lead')(bar * 16 + s)
          .map((e) => `${s}:${e.midi}:${e.len}`)
          .join(),
      ).join('|');
    for (let bar = 0; bar < 4; bar++) expect(leadBar(16 + bar)).toBe(leadBar(bar));
    // The chorus is higher than the verse.
    const mean = (from: number) => {
      const notes = song.events
        .slice(from * 16, (from + 8) * 16)
        .flat()
        .filter((e) => e.inst === 'lead');
      return notes.reduce((a, e) => a + e.midi, 0) / notes.length;
    };
    expect(mean(8)).toBeGreaterThan(mean(0) + 3);
  });
});

describe('Neukölln: techno and Arabic rhythms in turn', () => {
  const song = SONGS.neukoelln;
  const PART = 4 * STEPS_PER_BAR;
  const parts = Array.from({ length: song.steps / PART }, (_, i) =>
    song.events.slice(i * PART, (i + 1) * PART),
  );
  const count = (part: typeof song.events, inst: string) =>
    part.flat().filter((e) => e.inst === inst).length;

  it('changes every four bars: a club beat, then a goblet drum and a fiddle', () => {
    expect(parts).toHaveLength(8);
    for (const i of [0, 2, 4, 6]) {
      // Four on the floor, the bass between the beats, a busy acid line, no tune.
      parts[i].forEach((step, k) => {
        expect(step.filter((e) => e.inst === 'kick')).toHaveLength(k % 4 ? 0 : 1);
        if (k % 4 === 0) expect(step.some((e) => e.inst === 'bass')).toBe(false);
      });
      expect(count(parts[i], 'acid')).toBeGreaterThan(48);
      expect(count(parts[i], 'lead')).toBe(0);
    }
    for (const i of [1, 3, 5]) {
      expect(count(parts[i], 'kick')).toBe(0);
      expect(count(parts[i], 'acid')).toBe(0);
      expect(count(parts[i], 'lead')).toBeGreaterThan(15);
      expect(count(parts[i], 'dum')).toBeGreaterThanOrEqual(8);
      expect(count(parts[i], 'tek')).toBeGreaterThan(20);
    }
  });

  it('plays the two together at the end', () => {
    for (const inst of ['kick', 'dum', 'tek', 'lead'])
      expect(count(parts[7], inst), inst).toBeGreaterThan(0);
  });

  it('beats maqsum (dum tek · tek dum · tek ·) and saidi (dum tek · dum dum · tek ·)', () => {
    const strokes = (part: typeof song.events) =>
      [0, 2, 4, 6, 8, 10, 12, 14].map((k) => {
        const loud = part[k].filter((e) => e.vel === 1).map((e) => e.inst);
        return loud.includes('dum') ? 'D' : loud.includes('tek') ? 'T' : '-';
      });
    expect(strokes(parts[1]).join('')).toBe('DT-TD-T-');
    expect(strokes(parts[3]).join('')).toBe('DT-DD-T-');
  });

  it('is in E hijaz: tune and acid step from F to G♯, never G or F♯', () => {
    for (const inst of ['lead', 'acid']) {
      const notes = song.events.flat().filter((e) => e.inst === inst);
      const pcs = new Set(notes.map((e) => e.midi % 12));
      expect([...pcs].sort((a, b) => a - b)).toEqual([0, 2, 4, 5, 8, 9, 11]);
    }
  });
});

describe('Żywiec highland song', () => {
  const song = SONGS.zywiec;
  const at = (step: number) => song.events[step];
  const steps = Array.from({ length: song.steps }, (_, i) => i);

  it('is in D with the raised 4th: the fiddle plays G♯, never G', () => {
    const lead = song.events.flat().filter((e) => e.inst === 'lead');
    const pcs = new Set(lead.map((e) => e.midi % 12));
    expect(pcs.has(8)).toBe(true); // G♯
    expect(pcs.has(7)).toBe(false); // G
    // Every note is in D Lydian (D E F♯ G♯ A B C♯).
    for (const pc of pcs) expect([2, 4, 6, 8, 9, 11, 1]).toContain(pc);
    // It starts and ends at home: the loop's last note leads back into its first.
    const first = steps.flatMap(at).find((e) => e.inst === 'lead')!;
    const last = [...steps]
      .reverse()
      .flatMap(at)
      .find((e) => e.inst === 'lead')!;
    expect(Math.abs(first.midi - last.midi)).toBeLessThanOrEqual(2);
  });

  it('has a 2/4 dance feel: bass on the beats, chords on the off-beats', () => {
    for (const step of steps) {
      for (const e of at(step)) {
        if (e.inst === 'bass') expect(step % 4, `bass at ${step}`).toBe(0);
        if (e.inst === 'arp') expect(step % 4, `chord at ${step}`).toBe(2);
      }
    }
    // Every off-beat has a full chord.
    for (let step = 2; step < song.steps; step += 4)
      expect(at(step).filter((e) => e.inst === 'arp')).toHaveLength(3);
  });

  it('is played on a fiddle', () => {
    expect(song.leadVoice).toBe('fiddle');
    expect(SONGS.coastal.leadVoice).toBe('square');
  });
});

describe('MusicPlayer', () => {
  it('waits for audio to be unlocked, then starts the wanted song', async () => {
    const { ctx, factory } = fakeFactory();
    const a = new AudioEngine(factory);
    const music = new MusicPlayer(a);
    music.play('menu');
    music.tick();
    expect(music.playing).toBeNull();
    a.unlock();
    await Promise.resolve();
    music.tick();
    expect(music.playing).toBe('menu');
    expect(ctx.started.length).toBeGreaterThan(0);
  });

  it.each([
    'coastal',
    'zywiec',
    'kielce',
    'neukoelln',
    'pigeons',
    'baltic',
    'malta',
    'paintings',
    'reef',
  ] as const)(
    '%s loops seamlessly: every step is scheduled exactly once, on time, across the loop seam',
    async (id) => {
      const { ctx, music } = await setup();
      const song = SONGS[id];
      music.play(id);
      const t0 = ctx.currentTime + 0.05; // Playback start
      run(ctx, music, songLength(song) * 1.5);
      const dt = stepDuration(song);
      const counts = new Map<number, number>();
      for (const n of ctx.started) {
        const step = Math.round((n.started! - t0) / dt);
        expect(Math.abs(t0 + step * dt - n.started!)).toBeLessThan(1e-6); // exactly on the grid
        counts.set(step, (counts.get(step) ?? 0) + 1);
      }
      const lastStep = Math.floor((ctx.currentTime + LOOKAHEAD - t0) / dt) - 1;
      for (let step = 0; step <= lastStep; step++) {
        const expected = song.events[step % song.steps].reduce((n, e) => n + NODES[e.inst], 0);
        expect(counts.get(step) ?? 0, `step ${step}`).toBe(expected);
      }
      expect(lastStep).toBeGreaterThan(song.steps); // really crossed the seam
    },
  );

  it('the fiddle swells into a vibrato on held notes, and plays short notes straight', async () => {
    const { ctx, music } = await setup();
    music.play('zywiec');
    run(ctx, music, songLength(SONGS.zywiec) + 1);
    const fiddles = ctx.started.filter(
      (n): n is FakeOscillator => 'type' in n && (n as FakeOscillator).type === 'sawtooth',
    );
    expect(fiddles.length).toBeGreaterThan(100);
    let held = 0;
    for (const o of fiddles) {
      const ev = o.frequency.events;
      const hz = ev[0].value;
      const dur = o.stopped! - o.started! - 0.02; // how long it sounds
      const wobble = ev.filter((e) => e.kind === 'linear');
      if (dur <= VIBRATO.delay + 0.1) {
        expect(wobble).toHaveLength(0);
        continue;
      }
      held++;
      // Alternately above and below the note, by the vibrato depth, starting after the delay.
      expect(wobble.length).toBeGreaterThanOrEqual(dur > 0.4 ? 2 : 1);
      expect(wobble[0].time - o.started!).toBeGreaterThan(VIBRATO.delay);
      wobble.forEach((e, k) => {
        const cents = 1200 * Math.log2(e.value / hz);
        expect(cents).toBeCloseTo((k % 2 === 0 ? 1 : -1) * VIBRATO.depth * 100, 5);
        expect(e.time).toBeLessThanOrEqual(o.started! + dur);
      });
    }
    expect(held).toBeGreaterThan(20);
  });

  it('every song is mixed at a similar loudness', async () => {
    /** Rough energy per second: each note's peak² × length, over one loop. */
    const loudness = async (id: SongId) => {
      const { ctx, music } = await setup();
      music.play(id);
      const before = ctx.gains.length;
      run(ctx, music, songLength(SONGS[id]));
      let e = 0;
      for (const g of ctx.gains.slice(before + 1) as FakeGain[]) {
        const ev = g.gain.events;
        const peak = Math.max(...ev.map((x) => x.value));
        e += peak * peak * (ev.at(-1)!.time - ev[0].time);
      }
      return e / songLength(SONGS[id]);
    };
    const races = await Promise.all((['coastal', 'neon'] as const).map(loudness));
    const mean = (races[0] + races[1]) / 2;
    for (const id of [
      'zywiec',
      'kielce',
      'neukoelln',
      'pigeons',
      'baltic',
      'malta',
      'paintings',
      'reef',
    ] as const) {
      const ratio = (await loudness(id)) / mean;
      expect(ratio, id).toBeGreaterThan(0.6);
      expect(ratio, id).toBeLessThan(1.6);
    }
  });

  it.each(['neon', 'neukoelln'] as const)(
    'every note of %s starts and ends at silence',
    async (id) => {
      const { ctx, music } = await setup();
      music.play(id);
      const before = ctx.gains.length;
      run(ctx, music, 12);
      const notes = ctx.gains.slice(before + 1); // skip the song's output gain
      expect(notes.length).toBeGreaterThan(20);
      for (const g of notes) {
        expect(g.gain.events[0]).toMatchObject({ kind: 'set', value: 0 });
        const last = g.gain.events.at(-1)!;
        expect(last.value).toBeLessThanOrEqual(0.001);
      }
    },
  );

  it('plays through the Music bus, so the music slider controls it', async () => {
    const { a, ctx, music } = await setup();
    music.play('menu');
    const out = ctx.gains.find((g) => g.connections.includes(a.music! as never));
    expect(out).toBeTruthy();
  });

  it('crossfades between songs and retires the old one', async () => {
    const { ctx, music, a } = await setup();
    music.play('menu');
    run(ctx, music, 3);
    const menuOut = ctx.gains.find((g) => g.connections.includes(a.music! as never))!;
    music.play('coastal');
    expect(music.playing).toBe('coastal');
    const outs = ctx.gains.filter((g) => g.connections.includes(a.music! as never));
    expect(outs).toHaveLength(2);
    const coastalOut = outs[1];
    expect(menuOut.gain.events.at(-1)).toMatchObject({ kind: 'linear', value: 0 });
    expect(menuOut.gain.events.at(-1)!.time).toBeCloseTo(ctx.currentTime + CROSSFADE);
    expect(coastalOut.gain.events.at(-1)).toMatchObject({ kind: 'linear', value: 1 });
    // The old song keeps playing during the fade, then stops and is disconnected.
    const switchAt = ctx.currentTime;
    run(ctx, music, CROSSFADE + 1.5);
    const lateMenuNotes = ctx.started.filter((n) => n.started! > switchAt + CROSSFADE + 0.01);
    expect(lateMenuNotes.length).toBeGreaterThan(0); // coastal notes
    expect(menuOut.connections).toEqual([]);
    expect(a.log).toEqual(['music-menu', 'music-coastal']);
  });

  it('asking for the song already playing does not restart it', async () => {
    const { a, ctx, music } = await setup();
    music.play('menu');
    run(ctx, music, 1);
    music.play('menu');
    expect(a.log).toEqual(['music-menu']);
  });

  it('after a stall (hidden tab) it does not burst out every missed note', async () => {
    const { ctx, music } = await setup();
    music.play('menu');
    run(ctx, music, 1);
    const before = ctx.started.length;
    ctx.currentTime += 10;
    music.tick();
    const burst = ctx.started.slice(before);
    for (const n of burst) expect(n.started!).toBeGreaterThanOrEqual(ctx.currentTime - 0.011);
  });

  it('stop fades out', async () => {
    const { ctx, music } = await setup();
    music.play('neon');
    run(ctx, music, 1);
    music.stop();
    expect(music.playing).toBeNull();
    run(ctx, music, CROSSFADE + 1.2);
    const n = ctx.started.length;
    run(ctx, music, 2);
    expect(ctx.started.length).toBe(n);
  });
});
