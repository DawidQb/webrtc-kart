// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { AudioEngine } from '../src/audio/engine';
import { CROSSFADE, LOOKAHEAD, MusicPlayer } from '../src/audio/music';
import { SONGS, songLength, stepDuration, STEPS_PER_BAR, type SongId } from '../src/audio/songs';
import { reloadSettings } from '../src/settings';
import { fakeFactory, type FakeAudioContext } from './helpers/fake-audio';

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
});

const IDS: SongId[] = ['menu', 'coastal', 'neon'];
/** Nodes started per note, by instrument (see Playback.play). */
const NODES = { bass: 2, lead: 1, arp: 1, kick: 1, snare: 2, hat: 1 } as const;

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
        if (!['kick', 'snare', 'hat'].includes(e.inst)) {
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

  it('loops seamlessly: every step is scheduled exactly once, on time, across the loop seam', async () => {
    const { ctx, music } = await setup();
    const song = SONGS.coastal;
    music.play('coastal');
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
  });

  it('every note starts from silence and ends at silence (no clicks)', async () => {
    const { ctx, music } = await setup();
    music.play('neon');
    const before = ctx.gains.length;
    run(ctx, music, 4);
    const notes = ctx.gains.slice(before + 1); // skip the song's output gain
    expect(notes.length).toBeGreaterThan(20);
    for (const g of notes) {
      expect(g.gain.events[0]).toMatchObject({ kind: 'set', value: 0 });
      const last = g.gain.events.at(-1)!;
      expect(last.value).toBeLessThanOrEqual(0.001);
    }
  });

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
