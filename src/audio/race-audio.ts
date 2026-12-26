import type { ItemEvent } from '../game/items';
import type { KartEvent, KartState } from '../game/kart-physics';
import { forwardSpeed } from '../game/kart-physics';
import type { ProgressEvent } from '../game/race';
import type { Noise } from '../tracks/track';
import type { TrackDef } from '../tracks/types';
import type { AudioEngine } from './engine';
import { Cooing } from './coo';
import { SFX } from './sfx';
import { Deep } from './deep';
import { Surf } from './surf';
import { weatherAt, type Weather } from '../tracks/baltic/sea';
import { distanceGain, KartVoice } from './voices';

export interface AudioRacer {
  id: string;
  kart: KartState;
  isPlayer: boolean;
  throttle: number;
}

export interface Listener {
  x: number;
  y: number;
  z: number;
}

/** Turns race state and events into sounds. Silent until the AudioEngine is unlocked. */
export class RaceAudio {
  private readonly voices = new Map<string, KartVoice>();
  private lastCount = Infinity;
  private wentGo = false;
  private readonly lastWall = new Map<string, number>();

  private readonly cooing: Cooing | null;
  private readonly surf: Surf | null;
  private readonly deep: Deep | null;
  private weatherNow: Weather = weatherAt(0);
  private lastWings = -1;
  private lastAlert = -1;

  constructor(
    private readonly a: AudioEngine,
    /** What is heard round the track all the time. */
    ambience?: TrackDef['ambience'],
  ) {
    this.cooing = ambience === 'pigeons' ? new Cooing(a) : null;
    this.surf = ambience === 'sea' || ambience === 'malta' ? new Surf(a) : null;
    this.deep = ambience === 'reef' ? new Deep(a) : null;
  }

  /** Countdown beeps (3, 2, 1) and GO. `remaining` = seconds until GO (<= 0 once racing). */
  countdown(remaining: number): void {
    if (remaining > 0) {
      const n = Math.ceil(remaining);
      if (n < this.lastCount && n <= 3) SFX.countdown(this.a);
      this.lastCount = n;
    } else if (!this.wentGo) {
      this.wentGo = true;
      SFX.go(this.a);
    }
  }

  /** Restart (new countdown). */
  reset(): void {
    this.lastCount = Infinity;
    this.wentGo = false;
  }

  private gainFor(r: AudioRacer, l: Listener): number {
    if (r.isPlayer) return 1;
    const k = r.kart;
    return 0.8 * distanceGain(Math.hypot(k.x - l.x, k.y - l.y, k.z - l.z));
  }

  kartEvents(r: AudioRacer, events: readonly KartEvent[], l: Listener): void {
    if (!events.length) return;
    const g = this.gainFor(r, l);
    for (const e of events) {
      switch (e.type) {
        case 'wall': {
          // Scraping along a wall reports a hit every step: one thud per 0.25 s at most.
          const now = this.a.ctx?.currentTime ?? 0;
          if (e.impact > 2 && now - (this.lastWall.get(r.id) ?? -1) > 0.25) {
            this.lastWall.set(r.id, now);
            SFX.wall(this.a, e.impact, g);
          }
          break;
        }
        case 'splash':
          SFX.splash(this.a, e.speed, g);
          break;
        case 'land':
          if (e.impact > 4) SFX.land(this.a, e.impact, g);
          break;
        case 'mini-turbo':
          SFX.miniTurbo(this.a, e.tier, g);
          break;
        case 'drift-tier':
          if (r.isPlayer) SFX.driftTier(this.a, e.tier, g);
          break;
        case 'boost-pad':
          SFX.boost(this.a, g);
          break;
      }
    }
  }

  itemEvents(events: readonly ItemEvent[], racers: readonly AudioRacer[], l: Listener): void {
    for (const e of events) {
      const r = racers.find((x) => x.id === e.racer);
      if (!r) continue;
      if (e.type === 'pickup') {
        if (r.isPlayer) SFX.pickup(this.a);
      } else if (e.type === 'use') {
        SFX.use(this.a, e.kind, this.gainFor(r, l));
      } else if (e.type === 'hit') {
        SFX.spinOut(this.a, this.gainFor(r, l));
      } else if (e.type === 'block') {
        SFX.block(this.a, this.gainFor(r, l));
      } else if (e.type === 'swap') {
        SFX.swapped(this.a, this.gainFor(r, l));
      } else if (e.type === 'catch') {
        if (r.isPlayer) SFX.caught(this.a);
      } else if (e.type === 'bounce') {
        SFX.miniTurbo(this.a, 1, this.gainFor(r, l));
      }
    }
  }

  /** Something is after the player: beeps, the quicker the nearer it is (0..1; null: nothing). */
  alert(near: number | null, now: number): void {
    if (near === null) {
      this.lastAlert = -1;
      return;
    }
    if (this.lastAlert >= 0 && now - this.lastAlert < 0.75 - 0.62 * near) return;
    this.lastAlert = now;
    SFX.alert(this.a, near);
  }

  /** Birds taking off at these places: the nearest one is heard, at most four times a second. */
  wings(places: readonly { x: number; z: number }[], l: Listener): void {
    const now = this.a.ctx?.currentTime ?? 0;
    if (!places.length || now - this.lastWings < 0.25) return;
    const d = Math.min(...places.map((p) => Math.hypot(p.x - l.x, p.z - l.z)));
    const g = distanceGain(d);
    if (g < 0.02) return;
    this.lastWings = now;
    SFX.wings(this.a, g);
  }

  /** The weather the sea is heard in. */
  weather(w: Weather): void {
    this.weatherNow = w;
  }

  /** Something is heard at a place beside the track. */
  noise(n: Noise, l: Listener): void {
    // Loud things carry further than an engine does.
    const far =
      n.sound === 'crash' || n.sound === 'gate' || n.sound === 'scream'
        ? 1
        : n.sound === 'whale'
          ? 4
          : 3;
    SFX[n.sound](this.a, distanceGain(Math.hypot(n.x - l.x, n.z - l.z) / far));
  }

  /** Lap / finish jingles for the local player. */
  playerProgress(events: readonly ProgressEvent[]): void {
    for (const e of events) {
      if (e.type === 'finish') SFX.finish(this.a);
      else if (e.type === 'lap') SFX.lap(this.a);
    }
  }

  /** Per rendered frame: engines and screeches. */
  frame(racers: readonly AudioRacer[], l: Listener, paused: boolean): void {
    if (!this.a.ready) return;
    this.cooing?.tick(paused);
    this.surf?.tick(this.weatherNow, paused);
    this.deep?.tick(l.y, paused);
    for (const r of racers) {
      let v = this.voices.get(r.id);
      if (!v) {
        v = new KartVoice(this.a, r.isPlayer ? 1 : 0.55);
        this.voices.set(r.id, v);
      }
      const k = r.kart;
      v.update({
        speed: forwardSpeed(k),
        throttle: r.throttle,
        boosting: k.boost > 0,
        drifting: k.drifting && k.onGround,
        distance: r.isPlayer ? 0 : Math.hypot(k.x - l.x, k.y - l.y, k.z - l.z),
        paused,
      });
    }
  }

  dispose(): void {
    this.surf?.dispose();
    this.deep?.dispose();
    for (const v of this.voices.values()) v.dispose();
    this.voices.clear();
  }
}
