import * as THREE from 'three';
import { t } from '../i18n';
import { getTrack } from '../tracks';
import type { Track } from '../tracks/track';
import { buildTrackView, type TrackView } from '../tracks/track-mesh';
import type { TrackId } from '../tracks/types';
import { h } from '../ui/dom';
import { Hud } from '../ui/hud';
import { pauseOverlay, resultsOverlay, type ResultRow } from '../ui/overlays';
import { AiDriver, type AiContext } from './ai';
import { ChaseCam } from './chase-cam';
import { InputManager } from './input';
import {
  bumpKart,
  createKart,
  lerpAngle,
  NO_INPUT,
  poseOf,
  speedOf,
  stepKart,
  type KartEvent,
  type KartInput,
  type KartPose,
  type KartState,
} from './kart-physics';
import { KartView } from './kart-view';
import { Lighting } from './lights';
import { FixedStepper } from './loop';
import {
  COUNTDOWN,
  createProgress,
  isWrongWay,
  LAPS,
  standings,
  updateProgress,
  type Progress,
} from './race';
import type { RenderContext } from './renderer';
import type { Difficulty } from '../settings';

export type Controller = (k: KartState, track: Track, dt: number, ctx: AiContext) => KartInput;

export interface RacerSetup {
  id: string;
  name: string;
  color: number;
  /** 'player' = this device's keyboard/gamepad; 'ai' = computer driver. */
  control: 'player' | 'ai';
  /** Custom controller for 'ai' racers (defaults to an AiDriver at the session difficulty). */
  ai?: Controller;
}

export interface SessionOptions {
  trackId: TrackId;
  /** AI skill (used by the AI drivers). */
  difficulty?: Difficulty;
  /** Item boxes on/off (used by the power-up system). */
  powerUps?: boolean;
  laps?: number;
  racers: RacerSetup[];
  onQuit(): void;
  /** Random source for the grid order (tests can make it deterministic). */
  random?: () => number;
  /** Override the local player's controls (tests). Defaults to keyboard/gamepad. */
  readInput?: () => KartInput & { pause: boolean };
}

interface Racer {
  setup: RacerSetup;
  kart: KartState;
  prev: KartPose;
  view: KartView;
  progress: Progress;
  events: KartEvent[];
  /** Drives AI racers, and any racer after it finishes. */
  driver: AiDriver;
}

export type Phase = 'countdown' | 'racing' | 'results';

const RESULTS_DELAY = 2;

/** One race: simulation, views, HUD and overlays. */
export class RaceSession {
  readonly track: Track;
  readonly laps: number;
  phase: Phase = 'countdown';
  /** Seconds since the session (re)started. */
  clock = 0;
  /** Race clock (starts at GO). */
  raceTime = 0;
  paused = false;
  racers: Racer[] = [];

  private readonly trackView: TrackView;
  private readonly lights: Lighting;
  private readonly chase: ChaseCam;
  private readonly input = new InputManager();
  private readonly stepper: FixedStepper;
  private readonly hud: Hud;
  private readonly overlay: HTMLElement;
  private screen: { el: HTMLElement; dispose?: () => void } | null = null;
  private pauseHeld = false;
  private allHumansDoneAt: number | null = null;
  private camHint = -1;
  private visualTime = 0;

  constructor(
    root: HTMLElement,
    private readonly rc: RenderContext,
    private readonly opts: SessionOptions,
  ) {
    this.track = getTrack(opts.trackId);
    this.laps = opts.laps ?? LAPS;
    this.trackView = buildTrackView(this.track, rc.scene);
    this.lights = new Lighting(rc.scene, this.track.def.theme.night);
    this.chase = new ChaseCam(rc.camera, undefined, undefined, (pos) => this.constrainCamera(pos));
    this.stepper = new FixedStepper((dt) => this.step(dt));
    this.hud = new Hud(this.track);
    this.overlay = h('div', { class: 'overlay session' }, this.hud.el);
    root.appendChild(this.overlay);
    for (const setup of opts.racers) {
      const view = new KartView(setup.color);
      view.addTo(rc.scene);
      this.racers.push({
        setup,
        view,
        kart: createKart(this.track, 0, 0, 0),
        prev: { x: 0, y: 0, z: 0, yaw: 0 },
        progress: createProgress(),
        events: [],
        driver: this.makeDriver(setup, this.racers.length),
      });
    }
    this.reset();
  }

  private makeDriver(setup: RacerSetup, index: number): AiDriver {
    // Finished humans are driven by a competent AI so their kart keeps moving.
    const difficulty = setup.control === 'ai' ? (this.opts.difficulty ?? 'normal') : 'hard';
    return new AiDriver(this.track, difficulty, index * 7919 + 17);
  }

  get player(): Racer | undefined {
    return this.racers.find((r) => r.setup.control === 'player');
  }

  /** Put everyone back on a freshly shuffled grid and restart the countdown. */
  reset(): void {
    const rnd = this.opts.random ?? Math.random;
    const order = this.racers.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    order.forEach((ri, slot) => {
      const r = this.racers[ri];
      const p = this.track.gridSlot(slot);
      r.kart = createKart(this.track, p.x, p.z, p.yaw);
      r.prev = poseOf(r.kart);
      r.progress = createProgress();
      r.events = [];
      r.driver = this.makeDriver(r.setup, ri);
    });
    this.phase = 'countdown';
    this.clock = 0;
    this.raceTime = 0;
    this.allHumansDoneAt = null;
    this.paused = false;
    this.stepper.reset();
    this.closeScreen();
    const pl = this.player ?? this.racers[0];
    if (pl) this.chase.snap(pl.kart.x, pl.kart.y, pl.kart.z, pl.kart.yaw);
  }

  /** Fixed-step simulation. Public for tests. */
  step(dt: number): void {
    const inp = this.opts.readInput?.() ?? this.input.read();
    if (inp.pause && !this.pauseHeld && this.phase !== 'results') this.togglePause();
    this.pauseHeld = inp.pause;
    if (this.paused) return;

    this.clock += dt;
    if (this.phase === 'countdown' && this.clock >= COUNTDOWN) this.phase = 'racing';
    const racing = this.phase !== 'countdown';
    if (racing) this.raceTime = this.clock - COUNTDOWN;

    const ctx: AiContext = { karts: this.racers.map((r) => r.kart) };
    for (const r of this.racers) {
      r.prev = poseOf(r.kart);
      let input: KartInput;
      if (!racing) input = NO_INPUT;
      else if (r.progress.finished) input = r.driver.drive(r.kart, dt, ctx);
      else if (r.setup.control === 'player') input = inp;
      else if (r.setup.ai) input = r.setup.ai(r.kart, this.track, dt, ctx);
      else input = r.driver.drive(r.kart, dt, ctx);
      r.events = stepKart(r.kart, input, this.track, dt);
    }

    // Kart-to-kart bumps, resolved against a snapshot so order doesn't matter.
    const snap = this.racers.map((r) => ({
      x: r.kart.x,
      z: r.kart.z,
      vx: r.kart.vx,
      vz: r.kart.vz,
    }));
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = 0; j < this.racers.length; j++) {
        if (i === j) continue;
        const o = snap[j];
        bumpKart(this.racers[i].kart, o.x, o.z, o.vx, o.vz);
      }
    }

    for (const r of this.racers) {
      // Runs during the countdown too, so grid positions are ranked before GO.
      const evs = updateProgress(r.progress, this.track, r.kart.s, this.raceTime, this.laps);
      if (!racing) continue;
      const p = this.track.project(r.kart.x, r.kart.y, r.kart.z, r.kart.hint);
      r.progress.wrongWay = isWrongWay(r.kart.yaw, p.tx, p.tz, speedOf(r.kart))
        ? r.progress.wrongWay + dt
        : 0;
      if (r.setup.control === 'player') {
        for (const e of evs) {
          if (e.type === 'final-lap') this.hud.flash(t('hud.finalLap'), this.clock);
          if (e.type === 'finish') this.hud.flash(t('hud.finished'), this.clock, 3);
        }
      }
    }

    const humans = this.racers.filter((r) => r.setup.control === 'player');
    if (this.phase === 'racing' && humans.length && humans.every((r) => r.progress.finished)) {
      this.allHumansDoneAt ??= this.clock;
      if (this.clock - this.allHumansDoneAt >= RESULTS_DELAY) this.showResults();
    }
  }

  /** Called once per animation frame. */
  frame(elapsed: number): void {
    const alpha = this.stepper.advance(elapsed);
    if (!this.paused) this.visualTime += elapsed;
    for (const r of this.racers) {
      const pose = {
        x: r.prev.x + (r.kart.x - r.prev.x) * alpha,
        y: r.prev.y + (r.kart.y - r.prev.y) * alpha,
        z: r.prev.z + (r.kart.z - r.prev.z) * alpha,
        yaw: lerpAngle(r.prev.yaw, r.kart.yaw, alpha),
      };
      r.view.update(pose, r.kart, speedOf(r.kart), this.paused ? 0 : elapsed, this.visualTime);
      if (r === this.player) {
        this.chase.update(
          pose.x,
          pose.y,
          pose.z,
          pose.yaw,
          speedOf(r.kart),
          r.kart.boost > 0,
          elapsed,
        );
        this.lights.focus(r.view.root.position);
      }
    }
    // Hide other karts that are practically inside the camera (e.g. tailgating us).
    const cam = this.rc.camera.position;
    for (const r of this.racers) {
      if (r === this.player) continue;
      const p = r.view.root.position;
      r.view.setVisible(Math.hypot(p.x - cam.x, p.y + 0.6 - cam.y, p.z - cam.z) > 2.6);
    }
    this.trackView.update(this.visualTime);
    this.updateHud();
    this.rc.renderer.render(this.rc.scene, this.rc.camera);
  }

  private updateHud(): void {
    const pl = this.player;
    if (!pl) return;
    const order = standings(
      this.racers.map((r) => ({
        id: r.setup.id,
        distance: r.progress.distance,
        finishTime: r.progress.finishTime,
      })),
    );
    const pr = pl.progress;
    this.hud.countdown(this.phase === 'countdown' ? COUNTDOWN - this.clock : 0, this.raceTime);
    this.hud.update(
      {
        position: order.findIndex((o) => o.id === pl.setup.id) + 1,
        racers: this.racers.length,
        lap: pr.lap,
        laps: this.laps,
        raceTime: pr.finishTime ?? this.raceTime,
        lapTimes: pr.lapTimes,
        currentLap: this.raceTime - pr.lapStart,
        bestLap: pr.bestLap,
        wrongWay: pr.wrongWay > 1,
        finished: pr.finished,
        dots: this.racers.map((r) => ({
          x: r.kart.x,
          z: r.kart.z,
          color: `#${r.setup.color.toString(16).padStart(6, '0')}`,
          isPlayer: r === pl,
        })),
      },
      this.clock,
    );
  }

  /** Final standings as result rows. */
  results(): ResultRow[] {
    return standings(
      this.racers.map((r) => ({
        id: r.setup.id,
        distance: r.progress.distance,
        finishTime: r.progress.finishTime,
        r,
      })),
    ).map(({ r }) => ({
      name: r.setup.name,
      color: `#${r.setup.color.toString(16).padStart(6, '0')}`,
      time: r.progress.finishTime,
      bestLap: r.progress.bestLap,
      isPlayer: r.setup.control === 'player',
    }));
  }

  private showResults(): void {
    this.phase = 'results';
    this.openScreen({
      el: resultsOverlay(this.results(), {
        again: () => this.reset(),
        menu: () => this.opts.onQuit(),
      }),
    });
  }

  togglePause(): void {
    if (this.paused) {
      this.paused = false;
      this.closeScreen();
      return;
    }
    this.paused = true;
    this.openScreen(
      pauseOverlay({
        resume: () => this.togglePause(),
        restart: () => this.reset(),
        quit: () => this.opts.onQuit(),
      }),
    );
  }

  private openScreen(s: { el: HTMLElement; dispose?: () => void }): void {
    this.closeScreen();
    this.screen = s;
    this.overlay.appendChild(s.el);
    s.el.querySelector<HTMLButtonElement>('.btn.primary')?.focus();
  }

  private closeScreen(): void {
    if (!this.screen) return;
    this.screen.dispose?.();
    this.screen.el.remove();
    this.screen = null;
  }

  private constrainCamera(pos: THREE.Vector3): void {
    const pr = this.track.project(pos.x, pos.y, pos.z, this.camHint);
    this.camHint = pr.index;
    const max = this.track.wallOffset - 0.4;
    if (Math.abs(pr.d) > max) {
      const back = Math.abs(pr.d) - max;
      const side = Math.sign(pr.d);
      pos.x -= pr.tz * side * back;
      pos.z += pr.tx * side * back;
    }
    pos.y = Math.max(pos.y, this.track.groundHeight(pr) + 0.8);
  }

  dispose(): void {
    this.closeScreen();
    this.input.dispose();
    for (const r of this.racers) {
      r.view.removeFrom(this.rc.scene);
      r.view.dispose();
    }
    this.trackView.dispose();
    this.lights.dispose(this.rc.scene);
    this.overlay.remove();
  }
}
