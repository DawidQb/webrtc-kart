// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { AudioEngine, sliderGain } from '../src/audio/engine';
import { RaceAudio, type AudioRacer } from '../src/audio/race-audio';
import { SFX } from '../src/audio/sfx';
import { distanceGain, enginePitch } from '../src/audio/voices';
import { createKart } from '../src/game/kart-physics';
import { getTrack } from '../src/tracks';
import { reloadSettings, updateSettings } from '../src/settings';
import { fakeFactory, FakeOscillator, type FakeAudioContext } from './helpers/fake-audio';

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
});

async function unlocked() {
  const { ctx, factory } = fakeFactory();
  const a = new AudioEngine(factory);
  a.log = [];
  a.unlock();
  await Promise.resolve();
  return { a, ctx };
}

describe('AudioEngine', () => {
  it('stays silent and context-free until the first interaction, then unlocks', async () => {
    const { ctx, factory } = fakeFactory();
    const a = new AudioEngine(factory);
    SFX.go(a); // no context yet: a harmless no-op
    expect(a.ctx).toBeNull();
    const target = new EventTarget();
    a.unlockOnInteraction(target);
    target.dispatchEvent(new Event('keydown'));
    await Promise.resolve();
    expect(a.ctx).toBe(ctx);
    expect(ctx.state).toBe('running');
    a.dispose();
  });

  it('starts again on the next touch after a phone has stopped it (a call, another app)', async () => {
    const { ctx, factory } = fakeFactory();
    const a = new AudioEngine(factory);
    const target = new EventTarget();
    a.unlockOnInteraction(target);
    target.dispatchEvent(new Event('pointerdown'));
    await Promise.resolve();
    (ctx as { state: string }).state = 'interrupted';
    expect(a.ready).toBe(false);
    target.dispatchEvent(new Event('touchend'));
    await Promise.resolve();
    expect(a.ready).toBe(true);
    a.dispose();
  });

  it('survives a browser without WebAudio', () => {
    const a = new AudioEngine(() => {
      throw new Error('no audio');
    });
    a.unlock();
    expect(a.ready).toBe(false);
    SFX.finish(a);
  });

  it('applies volumes and mute from Settings to the buses', async () => {
    const { a } = await unlocked();
    expect(a.music!.gain.value).toBeCloseTo(sliderGain(0.6));
    expect(a.sfx!.gain.value).toBeCloseTo(sliderGain(0.8));
    expect(a.master!.gain.value).toBe(1);
    updateSettings({ sfxVolume: 0.5, musicVolume: 0 });
    expect(a.sfx!.gain.value).toBeCloseTo(0.25);
    expect(a.music!.gain.value).toBe(0);
    updateSettings({ muted: true });
    expect(a.master!.gain.value).toBe(0);
    updateSettings({ muted: false });
    expect(a.master!.gain.value).toBe(1);
    a.dispose();
  });

  it('volumes persist across reloads and are applied to a new engine', async () => {
    updateSettings({ sfxVolume: 0.3, muted: true });
    reloadSettings();
    const { a } = await unlocked();
    expect(a.sfx!.gain.value).toBeCloseTo(0.09);
    expect(a.master!.gain.value).toBe(0);
    a.dispose();
  });

  it('maps sliders to gain on a squared curve', () => {
    expect(sliderGain(0)).toBe(0);
    expect(sliderGain(0.5)).toBe(0.25);
    expect(sliderGain(1)).toBe(1);
    expect(sliderGain(2)).toBe(1);
  });
});

describe('sounds', () => {
  it('every sound effect schedules valid nodes into the SFX bus', async () => {
    const { a, ctx } = await unlocked();
    const all = [
      () => SFX.countdown(a),
      () => SFX.go(a),
      () => SFX.wall(a, 10),
      () => SFX.land(a, 8),
      () => SFX.miniTurbo(a, 1),
      () => SFX.miniTurbo(a, 2),
      () => SFX.driftTier(a, 2),
      () => SFX.boost(a),
      () => SFX.pickup(a),
      () => SFX.use(a, 'turbo'),
      () => SFX.use(a, 'oil'),
      () => SFX.use(a, 'puck'),
      () => SFX.spinOut(a),
      () => SFX.lap(a),
      () => SFX.finish(a),
    ];
    for (const play of all) {
      const before = ctx.started.length;
      play();
      const fresh = ctx.started.slice(before);
      expect(fresh.length).toBeGreaterThan(0);
      for (const n of fresh) expect(n.stopped).not.toBeNull(); // nothing left running
    }
    expect(a.log).toHaveLength(all.length);
  });

  it('distant sounds are quieter and far away ones are skipped', async () => {
    const { a, ctx } = await unlocked();
    const n = ctx.started.length;
    SFX.boost(a, 0);
    expect(ctx.started.length).toBe(n);
    expect(distanceGain(0)).toBe(1);
    expect(distanceGain(30)).toBeLessThan(distanceGain(10));
    expect(distanceGain(200)).toBe(0);
  });

  it('engine pitch rises with speed and with a boost', () => {
    expect(enginePitch(0, false)).toBeLessThan(enginePitch(10, false));
    expect(enginePitch(10, false)).toBeLessThan(enginePitch(24, false));
    expect(enginePitch(24, true)).toBeGreaterThan(enginePitch(24, false));
    expect(enginePitch(-8, false)).toBe(enginePitch(8, false)); // reversing revs too
  });
});

describe('RaceAudio', () => {
  const track = getTrack('coastal');
  const racer = (id: string, isPlayer: boolean, s = 10): AudioRacer => {
    const p = track.pointAt(s);
    return { id, kart: createKart(track, p.x, p.z, p.yaw, p.y), isPlayer, throttle: 1 };
  };

  it('beeps 3-2-1 then GO, once each, and again after a restart', async () => {
    const { a } = await unlocked();
    const ra = new RaceAudio(a);
    for (let r = 3; r > -1; r -= 1 / 60) ra.countdown(r);
    expect(a.log).toEqual(['countdown', 'countdown', 'countdown', 'go']);
    ra.reset();
    a.log = [];
    for (let r = 3; r > -0.5; r -= 1 / 60) ra.countdown(r);
    expect(a.log).toEqual(['countdown', 'countdown', 'countdown', 'go']);
  });

  it('plays kart events, with one wall thud per scrape', async () => {
    const { a, ctx } = await unlocked();
    const ra = new RaceAudio(a);
    const me = racer('me', true);
    const l = { x: me.kart.x, y: me.kart.y + 3, z: me.kart.z - 6 };
    for (let i = 0; i < 10; i++) {
      ra.kartEvents(me, [{ type: 'wall', impact: 6 }], l);
      ctx.currentTime += 1 / 60;
    }
    ra.kartEvents(me, [{ type: 'mini-turbo', tier: 2 }, { type: 'boost-pad' }], l);
    ra.kartEvents(me, [{ type: 'wall', impact: 1 }], l); // a light touch: silent
    expect(a.log).toEqual(['wall', 'mini-turbo-2', 'boost']);
  });

  it('item sounds: pickups only for the player, uses and spin-outs for everyone nearby', async () => {
    const { a } = await unlocked();
    const ra = new RaceAudio(a);
    const me = racer('me', true);
    const bot = racer('bot', false, 20);
    const l = { x: me.kart.x, y: me.kart.y + 3, z: me.kart.z };
    ra.itemEvents(
      [
        { type: 'pickup', racer: 'bot', kind: 'oil', box: 0 },
        { type: 'pickup', racer: 'me', kind: 'puck', box: 1 },
        { type: 'box', racer: 'me', box: 2 },
        { type: 'use', racer: 'bot', kind: 'oil' },
        { type: 'hit', racer: 'me', by: 'oil', owner: 'bot' },
      ],
      [me, bot],
      l,
    );
    expect(a.log).toEqual(['pickup', 'use-oil', 'spin-out']);
  });

  it('lap and finish jingles for the player', async () => {
    const { a } = await unlocked();
    const ra = new RaceAudio(a);
    ra.playerProgress([{ type: 'lap', lap: 1, time: 40 }, { type: 'final-lap' }]);
    ra.playerProgress([{ type: 'finish', time: 120 }]);
    expect(a.log).toEqual(['lap', 'finish']);
  });

  it('gives each kart an engine voice following its speed, silenced when paused', async () => {
    const { a, ctx } = await unlocked();
    const ra = new RaceAudio(a);
    const me = racer('me', true);
    const bot = racer('bot', false, 40);
    const l = { x: me.kart.x, y: me.kart.y + 3, z: me.kart.z };
    ra.frame([me, bot], l, false);
    const oscs = () => ctx.started.filter((n) => n instanceof FakeOscillator) as FakeOscillator[];
    expect(oscs()).toHaveLength(4); // two oscillators per kart
    const idle = oscs()[0].frequency.value;
    me.kart.vx = Math.sin(me.kart.yaw) * 20;
    me.kart.vz = Math.cos(me.kart.yaw) * 20;
    ra.frame([me, bot], l, false);
    expect(oscs()[0].frequency.value).toBeGreaterThan(idle);
    expect(oscs()).toHaveLength(4); // voices are reused
    const outs = (ctx as FakeAudioContext).gains;
    ra.frame([me, bot], l, true);
    // Each voice's output gain targets 0 when paused.
    const voiceOuts = outs.filter((g) => g.gain.events.at(-1)?.kind === 'target');
    expect(voiceOuts.some((g) => g.gain.value === 0)).toBe(true);
    ra.dispose();
    for (const o of oscs()) expect(o.stopped).not.toBeNull();
  });
});
