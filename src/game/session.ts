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
import { ItemSystem, racerAhead, type ItemEvent, type ItemRacer } from './items';
import { ItemsView } from './items-view';
import {
  ghostPose,
  GhostRecorder,
  loadRecords,
  recordFor,
  saveRecords,
  submitResult,
  type Ghost,
} from './time-trial';
import { SIM_DT } from './loop';
import type { AudioEngine } from '../audio/engine';
import { RaceAudio, type AudioRacer, type Listener } from '../audio/race-audio';
import { Lighting } from './lights';
import { FixedStepper } from './loop';
import {
  COUNTDOWN,
  createProgress,
  formatTime,
  isWrongWay,
  LAPS,
  standings,
  updateProgress,
  type Progress,
  type ProgressEvent,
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
  /** Sound output (silent if omitted). */
  audio?: AudioEngine;
  /** Time Trial: solo against a ghost of the best lap; records saved per track. */
  timeTrial?: boolean;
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
  /** Item button state last step (to detect presses). */
  itemHeld: boolean;
  /** Throttle input last step (engine sound). */
  throttle: number;
}

export type Phase = 'countdown' | 'racing' | 'results';

const RESULTS_DELAY = 2;
const GHOST_COLOR = 0x4dd0e1;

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
  items!: ItemSystem;
  private itemsView: ItemsView | null = null;
  /** Item events from the last step (for sound/effects and tests). */
  itemEvents: ItemEvent[] = [];
  /** Time Trial state (null in normal races). */
  tt: {
    ghost: Ghost | null;
    recorder: GhostRecorder;
    /** Recorder of the previous lap, kept in case the line crossing is undone. */
    prevRecorder: GhostRecorder | null;
    newLap: boolean;
    newRace: boolean;
  } | null = null;
  private ghostView: KartView | null = null;
  private ghostState: KartState | null = null;
  private readonly sound: RaceAudio | null;
  /** Simulation speed multiplier (dev/test aid). */
  simSpeed = 1;

  constructor(
    root: HTMLElement,
    private readonly rc: RenderContext,
    private readonly opts: SessionOptions,
  ) {
    this.track = getTrack(opts.trackId);
    this.sound = opts.audio ? new RaceAudio(opts.audio) : null;
    this.laps = opts.laps ?? LAPS;
    this.trackView = buildTrackView(this.track, rc.scene);
    this.lights = new Lighting(rc.scene, this.track.def.theme.night);
    this.chase = new ChaseCam(rc.camera, undefined, undefined, (pos) => this.constrainCamera(pos));
    this.stepper = new FixedStepper((dt) => this.step(dt));
    this.hud = new Hud(this.track);
    this.overlay = h('div', { class: 'overlay session' }, this.hud.el);
    root.appendChild(this.overlay);
    if (opts.timeTrial) {
      this.ghostView = new KartView(GHOST_COLOR);
      this.ghostView.setGhost(0.45);
      this.ghostView.addTo(rc.scene);
      this.ghostView.setVisible(false);
    }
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
        itemHeld: false,
        throttle: 0,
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
      r.kart = createKart(this.track, p.x, p.z, p.yaw, p.y);
      r.prev = poseOf(r.kart);
      r.progress = createProgress();
      r.events = [];
      r.driver = this.makeDriver(r.setup, ri);
      r.itemHeld = false;
    });
    this.itemsView?.dispose();
    this.items = new ItemSystem(
      this.track,
      !this.opts.timeTrial && (this.opts.powerUps ?? true),
      rnd,
    );
    this.tt = this.opts.timeTrial
      ? {
          ghost: recordFor(this.opts.trackId).ghost,
          recorder: new GhostRecorder(),
          prevRecorder: null,
          newLap: false,
          newRace: false,
        }
      : null;
    this.itemsView = new ItemsView(this.rc.scene, this.items);
    this.itemEvents = [];
    this.phase = 'countdown';
    this.sound?.reset();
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
    this.sound?.countdown(COUNTDOWN - this.clock);

    const karts = this.racers.map((r) => r.kart);
    const hazards = this.items.slicks;
    const inputs = new Map<Racer, KartInput>();
    for (const r of this.racers) {
      r.prev = poseOf(r.kart);
      let input: KartInput;
      if (!racing) input = NO_INPUT;
      else if (r.setup.control === 'player' && !r.progress.finished) input = inp;
      else {
        const ctx = this.aiContext(r, karts, hazards);
        if (r.setup.ai && !r.progress.finished) input = r.setup.ai(r.kart, this.track, dt, ctx);
        else input = r.driver.drive(r.kart, dt, ctx);
      }
      inputs.set(r, input);
      r.throttle = input.throttle;
      r.events = stepKart(r.kart, input, this.track, dt);
    }

    // Kart-to-kart bumps, resolved against a snapshot so order doesn't matter.
    const snap = this.racers.map((r) => ({
      x: r.kart.x,
      y: r.kart.y,
      z: r.kart.z,
      vx: r.kart.vx,
      vz: r.kart.vz,
    }));
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = 0; j < this.racers.length; j++) {
        if (i === j) continue;
        const o = snap[j];
        bumpKart(this.racers[i].kart, o.x, o.z, o.vx, o.vz, o.y);
      }
    }

    for (const r of this.racers) {
      // Runs during the countdown too, so grid positions are ranked before GO.
      const lapBefore = r.progress.lap;
      const evs = updateProgress(r.progress, this.track, r.kart.s, this.raceTime, this.laps);
      if (!racing) continue;
      if (this.tt && r === this.player) this.timeTrialStep(r, lapBefore, evs);
      const p = this.track.project(r.kart.x, r.kart.y, r.kart.z, r.kart.hint);
      r.progress.wrongWay = isWrongWay(r.kart.yaw, p.tx, p.tz, speedOf(r.kart))
        ? r.progress.wrongWay + dt
        : 0;
      this.sound?.kartEvents(this.audioRacer(r), r.events, this.listener);
      if (r.setup.control === 'player') {
        this.sound?.playerProgress(evs);
        for (const e of evs) {
          if (e.type === 'final-lap') this.hud.flash(t('hud.finalLap'), this.clock);
          if (e.type === 'finish') this.hud.flash(t('hud.finished'), this.clock, 3);
        }
      }
    }

    // Power-ups (after positions are known, so pucks target the right kart).
    this.itemEvents = this.items.step(dt, this.raceTime, this.itemRacers(inputs));
    if (this.itemEvents.length)
      this.sound?.itemEvents(
        this.itemEvents,
        this.racers.map((r) => this.audioRacer(r)),
        this.listener,
      );

    const humans = this.racers.filter((r) => r.setup.control === 'player');
    if (this.phase === 'racing' && humans.length && humans.every((r) => r.progress.finished)) {
      this.allHumansDoneAt ??= this.clock;
      if (this.clock - this.allHumansDoneAt >= RESULTS_DELAY) this.showResults();
    }
  }

  /** Record the ghost, and save laps / races that beat the records. */
  private timeTrialStep(r: Racer, lapBefore: number, evs: ProgressEvent[]): void {
    const tt = this.tt!;
    const p = r.progress;
    if (p.lap > lapBefore) {
      let records = null;
      for (const e of evs) {
        if (e.type === 'lap') {
          records ??= loadRecords();
          const res = submitResult(records, this.opts.trackId, {
            lap: { time: e.time, ghost: tt.recorder.finish(e.time) },
          });
          if (res.newLap) {
            tt.newLap = true;
            tt.ghost = recordFor(this.opts.trackId, records).ghost;
            this.hud.flash(t('tt.newRecord'), this.clock);
          }
        } else if (e.type === 'finish') {
          records ??= loadRecords();
          if (submitResult(records, this.opts.trackId, { race: e.time }).newRace) tt.newRace = true;
        }
      }
      if (records) saveRecords(records);
      tt.prevRecorder = tt.recorder;
      tt.recorder = new GhostRecorder();
      tt.recorder.start();
    } else if (p.lap < lapBefore && tt.prevRecorder) {
      // Reversed back over the line: carry on recording the lap we were in.
      tt.recorder = tt.prevRecorder;
      tt.prevRecorder = null;
    }
    if (p.lap >= 1 && !p.finished) {
      const k = r.kart;
      tt.recorder.sample(this.raceTime - p.lapStart, k.x, k.y, k.z, k.yaw);
    }
  }

  private audioRacer(r: Racer): AudioRacer {
    return {
      id: r.setup.id,
      kart: r.kart,
      isPlayer: r.setup.control === 'player',
      throttle: r.throttle,
    };
  }

  /** Where sounds are heard from: the camera. */
  private get listener(): Listener {
    return this.rc.camera.position;
  }

  private itemRacers(inputs: Map<Racer, KartInput>): ItemRacer[] {
    return this.racers.map((r) => {
      const pressed = inputs.get(r)?.item ?? false;
      const use = pressed && !r.itemHeld;
      r.itemHeld = pressed;
      return {
        id: r.setup.id,
        kart: r.kart,
        distance: r.progress.distance,
        use,
        finished: r.progress.finished,
      };
    });
  }

  private aiContext(
    r: Racer,
    karts: KartState[],
    hazards: readonly { x: number; z: number }[],
  ): AiContext {
    const h = this.items.holding(r.setup.id);
    const me = this.racers.map((o) => ({
      id: o.setup.id,
      kart: o.kart,
      distance: o.progress.distance,
      use: false,
      finished: o.progress.finished,
    }));
    const self = me.find((m) => m.id === r.setup.id)!;
    const ahead = racerAhead(self, me);
    let behind: number | null = null;
    for (const o of me) {
      const gap = self.distance - o.distance;
      if (o !== self && gap > 0 && (behind === null || gap < behind)) behind = gap;
    }
    return {
      karts,
      hazards,
      item: h ? { kind: h.kind, ready: this.raceTime >= h.readyAt } : null,
      gapAhead: ahead ? ahead.distance - self.distance : null,
      gapBehind: behind,
    };
  }

  /** Called once per animation frame. */
  frame(elapsed: number): void {
    // simSpeed > 1 (tests only) simulates several frames' worth per rendered frame.
    let alpha = 0;
    for (let i = 0; i < this.simSpeed; i++) alpha = this.stepper.advance(elapsed);
    if (!this.paused) this.visualTime += elapsed * this.simSpeed;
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
    this.updateGhost(alpha);
    this.sound?.frame(
      this.racers.map((r) => this.audioRacer(r)),
      this.listener,
      this.paused,
    );
    this.itemsView?.update(this.raceTime, this.visualTime);
    this.trackView.update(this.visualTime);
    this.updateHud();
    this.rc.renderer.render(this.rc.scene, this.rc.camera);
  }

  private updateGhost(alpha: number): void {
    const pl = this.player;
    if (!this.ghostView || !this.tt || !pl) return;
    const p = pl.progress;
    // The karts are drawn (1 - alpha) steps behind the simulation; keep the ghost in step.
    const t = this.raceTime - p.lapStart - (1 - alpha) * SIM_DT;
    const pose =
      this.tt.ghost && this.phase !== 'countdown' && p.lap >= 1 && !p.finished
        ? ghostPose(this.tt.ghost, t)
        : null;
    this.ghostView.setVisible(!!pose);
    if (pose) {
      // A still kart state: no drift, boost or steering animation.
      this.ghostState ??= createKart(this.track, 0, 0, 0);
      this.ghostView.update(pose, this.ghostState, 0, 0, this.visualTime);
    }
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
        position: this.tt ? null : order.findIndex((o) => o.id === pl.setup.id) + 1,
        racers: this.racers.length,
        lap: pr.lap,
        laps: this.laps,
        raceTime: pr.finishTime ?? this.raceTime,
        lapTimes: pr.lapTimes,
        currentLap: this.raceTime - pr.lapStart,
        bestLap: pr.bestLap,
        wrongWay: pr.wrongWay > 1,
        item: this.items.enabled ? this.hudItem(pl.setup.id) : undefined,
        record: this.tt ? (this.ttRecord ?? null) : undefined,
        finished: pr.finished,
        dots: [
          ...this.racers.map((r) => ({
            x: r.kart.x,
            z: r.kart.z,
            color: `#${r.setup.color.toString(16).padStart(6, '0')}`,
            isPlayer: r === pl,
          })),
          ...(this.ghostView?.root.visible
            ? [
                {
                  x: this.ghostView.root.position.x,
                  z: this.ghostView.root.position.z,
                  color: `#${GHOST_COLOR.toString(16)}`,
                  isPlayer: false,
                  ghost: true,
                },
              ]
            : []),
        ],
      },
      this.clock,
    );
  }

  /** Saved best lap, cached per lap so the HUD doesn't read storage every frame. */
  private get ttRecord(): number | null {
    const key = `${this.player?.progress.lap}`;
    if (this.ttRecordCache?.key !== key)
      this.ttRecordCache = { key, value: recordFor(this.opts.trackId).bestLap };
    return this.ttRecordCache.value;
  }
  private ttRecordCache: { key: string; value: number | null } | null = null;

  private hudItem(id: string) {
    const h = this.items.holding(id);
    return h ? { kind: h.kind, rolling: Math.max(0, h.readyAt - this.raceTime) } : null;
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
      el: resultsOverlay(
        this.results(),
        {
          again: () => this.reset(),
          menu: () => this.opts.onQuit(),
        },
        this.recordNotes(),
      ),
    });
  }

  private recordNotes(): { text: string; highlight?: boolean }[] {
    if (!this.tt) return [];
    const rec = recordFor(this.opts.trackId);
    const notes = [
      { text: `${t('tt.bestLap')}: ${formatTime(rec.bestLap)}`, highlight: this.tt.newLap },
      { text: `${t('tt.bestRace')}: ${formatTime(rec.bestRace)}`, highlight: this.tt.newRace },
    ];
    if (this.tt.newLap || this.tt.newRace)
      notes.unshift({ text: t('tt.newRecord'), highlight: true });
    return notes;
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
    this.sound?.dispose();
    this.closeScreen();
    this.input.dispose();
    for (const r of this.racers) {
      r.view.removeFrom(this.rc.scene);
      r.view.dispose();
    }
    this.itemsView?.dispose();
    if (this.ghostView) {
      this.ghostView.removeFrom(this.rc.scene);
      this.ghostView.dispose();
    }
    this.trackView.dispose();
    this.lights.dispose(this.rc.scene);
    this.overlay.remove();
  }
}
