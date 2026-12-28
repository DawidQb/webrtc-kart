import * as THREE from 'three';
import type { DriverId } from './drivers';
import { t } from '../i18n';
import { getTrack } from '../tracks';
import type { Conditions, Track, World } from '../tracks/track';
import { buildTrackView, type TrackView } from '../tracks/track-mesh';
import { Sea } from '../tracks/baltic/sea';
import { worldOf } from '../tracks/world';
import type { TrackId } from '../tracks/types';
import { h } from '../ui/dom';
import { Hud } from '../ui/hud';
import { leaveOverlay, pauseOverlay, resultsOverlay, type ResultRow } from '../ui/overlays';
import { TouchControls } from '../ui/touch-controls';
import type { NetKart } from '../net/protocol';
import type { RaceEvent, RaceNet } from '../net/race-net';
import { AiDriver, type AiContext } from './ai';
import { ChaseCam } from './chase-cam';
import { InputManager } from './input';
import { TouchInput } from './touch';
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
import {
  ItemRoad,
  ItemSystem,
  racerAhead,
  type ItemEvent,
  type ItemRacer,
  type RemoteItemEvent,
} from './items';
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
import { FixedStepper, MAX_FRAME } from './loop';
import {
  carryProgress,
  COUNTDOWN,
  createProgress,
  formatTime,
  isWrongWay,
  LAPS,
  raceDistance,
  standings,
  updateProgress,
  type Progress,
  type ProgressEvent,
} from './race';
import { applyView, type RenderContext } from './renderer';
import type { Difficulty } from '../settings';

export type Controller = (k: KartState, track: Track, dt: number, ctx: AiContext) => KartInput;

export interface RacerSetup {
  id: string;
  name: string;
  color: number;
  driver?: DriverId;
  /**
   * 'player' = this device's keyboard/gamepad/touch screen; 'ai' = computer driver; 'remote' = simulated
   * by the other device in an online race (state arrives over the network).
   */
  control: 'player' | 'ai' | 'remote';
  /** Counts as a human for the finish rules (default: control === 'player'). */
  human?: boolean;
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
  /** Played with the fingers: on-screen controls (a gamepad, once used, replaces them). */
  touch?: boolean;
  /** Override the local player's controls (tests). Defaults to keyboard/gamepad/touch. */
  readInput?: () => KartInput & { pause: boolean };
  /**
   * Online race. Racer i is slot i on both devices; the host simulates its player and the
   * bots, the guest its player. Each device decides about its own karts (laps, items, hits);
   * the host decides the final results.
   */
  net?: RaceNet;
  /** Online: "Rematch" on the results screen (back to the lobby, same connection). */
  onRematch?: () => void;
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
  /** Lap distance that `progress` knows about. */
  lapS: number;
  /** Ran into a wall or another kart in this step. */
  bumped: boolean;
  /** Throttle input last step (engine sound). */
  throttle: number;
  /** Online: the player disconnected; their kart is removed (DNF unless already finished). */
  gone?: boolean;
}

export type Phase = 'countdown' | 'racing' | 'results';

const RESULTS_DELAY = 2;
/** Online: once one human finishes, the other has this long before being marked DNF. */
export const DNF_TIMEOUT = 30;
/** Online: kart states are sent every this many simulation steps (60 Hz / 2 = 30 Hz). */
const STATE_EVERY = 2;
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
  private readonly input: InputManager;
  private readonly touch: TouchControls | null = null;
  private readonly stepper: FixedStepper;
  private readonly hud: Hud;
  private readonly overlay: HTMLElement;
  private screen: { el: HTMLElement; dispose?: () => void } | null = null;
  private pauseHeld = false;
  private allHumansDoneAt: number | null = null;
  private camHint = -1;
  /** What takes part in the race besides the karts: the sea, a day going by (on some tracks). */
  readonly world: World | null;
  /** The road as the karts find it: the world's doing, and the ramps people put down. */
  private road: Conditions | null = null;
  private news: World['news'] = null;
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
  private readonly net: RaceNet | null;
  private firstHumanDoneAt: number | null = null;
  private stepCount = 0;
  /** Online: final results as decided by the host. */
  private finalRows: ResultRow[] | null = null;
  /** Online: the friend disconnected; from then on this device simulates everything left. */
  netLost = false;
  private banner: HTMLElement | null = null;

  constructor(
    root: HTMLElement,
    private readonly rc: RenderContext,
    private readonly opts: SessionOptions,
  ) {
    this.track = getTrack(opts.trackId);
    this.net = opts.net ?? null;
    this.net?.bind(() => this.clock);
    this.sound = opts.audio ? new RaceAudio(opts.audio, this.track.def.ambience) : null;
    this.laps = opts.laps ?? this.track.def.laps ?? LAPS;
    this.world = worldOf(this.track, this.laps);
    applyView(rc, this.track.def.theme);
    this.trackView = buildTrackView(this.track, rc.scene);
    this.lights = new Lighting(rc.scene, this.track.def.theme, opts.touch ? 1024 : undefined);
    this.chase = new ChaseCam(rc.camera, undefined, undefined, (pos) => this.constrainCamera(pos));
    this.stepper = new FixedStepper((dt) => this.step(dt));
    this.hud = new Hud(this.track);
    this.overlay = h('div', { class: 'overlay session' }, this.hud.el);
    const thumbs = opts.touch ? new TouchInput() : null;
    this.input = new InputManager(undefined, thumbs);
    if (thumbs) {
      this.touch = new TouchControls(thumbs, {
        pause: () => this.phase !== 'results' && this.togglePause(),
        quit: () => this.quit(),
        hidden: () => this.stopFor('away'),
      });
      this.overlay.append(...this.touch.els);
    }
    root.appendChild(this.overlay);
    if (opts.timeTrial) {
      this.ghostView = new KartView(GHOST_COLOR, this.opts.racers[0]?.driver);
      this.ghostView.setGhost(0.45);
      this.ghostView.addTo(rc.scene);
      this.ghostView.setVisible(false);
    }
    for (const setup of opts.racers) {
      const view = new KartView(setup.color, setup.driver);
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
        lapS: 0,
        bumped: false,
        throttle: 0,
      });
    }
    this.reset();
    this.warmUp();
  }

  /**
   * Compile every shader the race can need now, not when something first shows up mid-race
   * (a kart's first boost flame, the first oil slick): compiling waits for the GPU, which on a
   * slow device (or software WebGL) froze the page for seconds — long enough for the friend
   * to give up on us online.
   */
  private warmUp(): void {
    const { scene, camera, renderer } = this.rc;
    const samples = this.itemsView?.samples() ?? [];
    for (const m of samples) scene.add(m);
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    renderer.compile?.(scene, camera);
    // Karts turn see-through as ghosts.
    for (const r of this.racers) r.view.setFade(0.5);
    renderer.compile?.(scene, camera);
    for (const r of this.racers) r.view.setFade(1);
    for (const o of hidden) o.visible = false;
    for (const m of samples) scene.remove(m);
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
      r.lapS = r.kart.s;
      r.bumped = false;
    });
    this.itemsView?.dispose();
    this.items = new ItemSystem(
      this.track,
      !this.opts.timeTrial && (this.opts.powerUps ?? true),
      rnd,
      // Online, each device numbers its slicks and pucks in its own range.
      this.net?.role === 'guest' ? 1_000_000 : 0,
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
    this.items.world = this.world;
    this.road = this.items.enabled ? new ItemRoad(() => this.items, this.world) : this.world;
    this.world?.reset();
    this.news = null;
    this.itemsView = new ItemsView(this.rc.scene, this.items);
    this.itemEvents = [];
    this.phase = 'countdown';
    this.sound?.reset();
    this.clock = 0;
    this.raceTime = 0;
    this.allHumansDoneAt = null;
    this.firstHumanDoneAt = null;
    this.finalRows = null;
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
    if (this.paused || this.upright) return;

    this.clock += dt;
    if (this.net && !this.netLost && this.net.lost) this.friendLost();
    const remoteItems = this.online ? this.applyNetEvents() : [];
    if (this.phase === 'countdown' && this.clock >= COUNTDOWN) this.phase = 'racing';
    const racing = this.phase !== 'countdown';
    if (racing) this.raceTime = this.clock - COUNTDOWN;
    this.sound?.countdown(COUNTDOWN - this.clock);
    if (this.world) this.stepWorld(this.world);

    const karts = this.active.map((r) => r.kart);
    // Good drivers can tell a decoy from a real box.
    const hazards =
      this.opts.difficulty === 'easy'
        ? this.items.slicks
        : [...this.items.slicks, ...this.items.decoys];
    const inputs = new Map<Racer, KartInput>();
    this.racers.forEach((r, slot) => {
      if (r.gone) return;
      r.prev = poseOf(r.kart);
      if (r.setup.control === 'remote') {
        this.applyRemoteKart(r, slot);
        inputs.set(r, NO_INPUT);
        return;
      }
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
      r.events = stepKart(r.kart, input, this.track, dt, this.road);
      r.bumped = r.events.some((e) => e.type === 'wall' && e.impact > 2);
    });

    // Kart-to-kart bumps, resolved against a snapshot so order doesn't matter.
    const snap = this.racers.map((r) => ({
      x: r.kart.x,
      y: r.kart.y,
      z: r.kart.z,
      vx: r.kart.vx,
      vz: r.kart.vz,
    }));
    for (let i = 0; i < this.racers.length; i++) {
      // Each device pushes only its own karts (the other device pushes its own).
      const me = this.racers[i];
      if (me.setup.control === 'remote' || me.gone) continue;
      if (this.items.untouchable(me.setup.id, this.raceTime)) continue;
      for (let j = 0; j < this.racers.length; j++) {
        const other = this.racers[j];
        if (i === j || other.gone) continue;
        if (this.items.untouchable(other.setup.id, this.raceTime)) continue;
        const o = snap[j];
        if (bumpKart(me.kart, o.x, o.z, o.vx, o.vz, o.y)) me.bumped = true;
      }
    }

    this.racers.forEach((r, slot) => {
      if (r.gone) return;
      if (r.setup.control === 'remote') {
        // Lap and checkpoint come from the owner; the distance from where we see the kart.
        r.progress.distance = raceDistance(r.progress, this.track, r.kart.s, this.laps);
        return;
      }
      // Runs during the countdown too, so grid positions are ranked before GO.
      const lapBefore = r.progress.lap;
      const cpBefore = r.progress.cp;
      const evs = updateProgress(r.progress, this.track, r.kart.s, this.raceTime, this.laps);
      r.lapS = r.kart.s;
      this.sendProgress(r, slot, lapBefore, cpBefore, evs);
      if (!racing) return;
      if (this.tt && r === this.player) this.timeTrialStep(r, lapBefore, evs);
      const p = this.track.project(r.kart.x, r.kart.y, r.kart.z, r.kart.hint);
      r.progress.wrongWay = isWrongWay(r.kart.yaw, p.tx, p.tz, speedOf(r.kart))
        ? r.progress.wrongWay + dt
        : 0;
      this.sound?.kartEvents(this.audioRacer(r), r.events, this.listener);
      this.cheer(r, evs);
    });

    // Power-ups (after positions are known, so pucks target the right kart).
    const own = this.items.step(dt, this.raceTime, this.itemRacers(inputs));
    if (this.online) this.sendItemEvents(own);
    for (const e of own) if (e.type === 'swap') this.swapped(e);
    this.itemEvents = [...remoteItems, ...own];
    if (this.itemEvents.length) this.itemsView?.events(this.itemEvents);
    if (this.itemEvents.length)
      this.sound?.itemEvents(
        this.itemEvents,
        this.racers.map((r) => this.audioRacer(r)),
        this.listener,
      );

    const pl = this.player;
    if (pl && racing && !pl.progress.finished)
      this.sound?.alert(this.items.threat(pl.setup.id, this.raceTime)?.near ?? null, this.raceTime);

    if (this.online && this.stepCount++ % STATE_EVERY === 0) {
      this.net!.sendState(
        this.clock,
        this.racers.flatMap((r, slot) => (r.setup.control === 'remote' ? [] : [toNet(r, slot)])),
      );
    }

    const humans = this.active.filter(isHuman);
    if (this.phase !== 'racing' || !humans.length) return;
    // Online, only the host decides when the race is over (unless the host is gone).
    if (this.online && this.net!.role === 'guest') return;
    const done = humans.filter((r) => r.progress.finished);
    if (done.length) this.firstHumanDoneAt ??= this.clock;
    if (done.length === humans.length) {
      this.allHumansDoneAt ??= this.clock;
      if (this.clock - this.allHumansDoneAt >= RESULTS_DELAY) this.finishRace();
    } else if (this.net && this.clock - (this.firstHumanDoneAt ?? Infinity) >= DNF_TIMEOUT) {
      // The other human is marked DNF (no time); bots still racing are placed by position.
      this.finishRace();
    }
  }

  /** Online: tell the other device how far one of our karts has got. */
  private sendProgress(
    r: Racer,
    slot: number,
    lapBefore: number,
    cpBefore: number,
    evs: readonly ProgressEvent[],
  ): void {
    if (!this.online) return;
    const { lap, cp, finishTime, bestLap } = r.progress;
    if (lap !== lapBefore || cp !== cpBefore) this.net!.send({ t: 'progress', slot, lap, cp });
    if (evs.some((e) => e.type === 'finish'))
      this.net!.send({ t: 'finish', slot, time: finishTime!, bestLap });
  }

  /** Jingles and banners for the player's laps. */
  private cheer(r: Racer, evs: readonly ProgressEvent[]): void {
    if (r.setup.control !== 'player') return;
    this.sound?.playerProgress(evs);
    for (const e of evs) {
      if (e.type === 'final-lap') this.hud.flash(t('hud.finalLap'), this.clock);
      if (e.type === 'finish') this.hud.flash(t('hud.finished'), this.clock, 3);
    }
  }

  /** Two karts have changed places: their laps go with them, and nothing slides across. */
  private swapped(e: Extract<ItemEvent, { type: 'swap' }>): void {
    this.racers.forEach((r, slot) => {
      if (r.setup.id !== e.racer && r.setup.id !== e.owner) return;
      if (r.setup.control === 'remote' || r.gone) return;
      const { lap, cp } = r.progress;
      const evs = carryProgress(r.progress, this.track, r.lapS, r.kart.s, this.raceTime, this.laps);
      r.lapS = r.kart.s;
      this.sendProgress(r, slot, lap, cp, evs);
      this.cheer(r, evs);
      r.prev = poseOf(r.kart);
      if (r === this.player) this.chase.snap(r.kart.x, r.kart.y, r.kart.z, r.kart.yaw);
    });
  }

  /**
   * The surroundings go with how far the race has got, so they are the same on both devices of
   * an online race; what moves in them goes with the race clock.
   */
  private stepWorld(world: World): void {
    const whole = this.laps * this.track.length;
    const first = (rs: Racer[]) => Math.max(0, ...rs.map((r) => r.progress.distance)) / whole;
    const before = world.time;
    const leader = first(this.active);
    const humans = this.active.filter(isHuman);
    world.advance(this.clock - COUNTDOWN, leader, humans.length ? first(humans) : leader);
    for (const n of world.noises(before)) this.sound?.noise(n, this.listener);
    if (world.news === this.news) return;
    this.news = world.news;
    if (this.news) this.hud.flash(t(this.news), this.clock, 4);
  }

  private finishRace(): void {
    if (this.online) {
      const order = this.standingSlots();
      this.net!.send({
        t: 'results',
        rows: order.map((slot) => {
          const p = this.racers[slot].progress;
          return { slot, time: p.finishTime, bestLap: p.bestLap };
        }),
      });
    }
    this.showResults();
  }

  /** Online and still connected. */
  private get online(): boolean {
    return !!this.net && !this.netLost;
  }

  /** Racers still in the race (online, a disconnected player's kart is removed). */
  private get active(): Racer[] {
    return this.racers.filter((r) => !r.gone);
  }

  /**
   * The friend disconnected: their kart is removed (DNF unless they had finished), and if they
   * were the host, this device takes over the bots from their last known states.
   */
  private friendLost(): void {
    this.netLost = true;
    this.racers.forEach((r, slot) => {
      if (r.setup.control !== 'remote') return;
      if (isHuman(r)) {
        r.gone = true;
        r.view.setVisible(false);
        this.items.held.delete(r.setup.id);
      } else {
        r.setup = { ...r.setup, control: 'ai' };
        // Lap start and lap times were tracked from the host's progress reports.
        r.driver = this.makeDriver(r.setup, slot);
      }
    });
    this.banner = h('div', { class: 'net-banner', role: 'status' }, t('mp.friendLeft'));
    this.overlay.appendChild(this.banner);
    // Already on the results screen: no rematch any more.
    if (this.phase === 'results') this.openResults();
  }

  /** Online: a remote kart takes the smoothed state its owner sent. */
  private applyRemoteKart(r: Racer, slot: number): void {
    const n = this.net!.sample(slot, this.clock);
    r.events = [];
    if (!n) return;
    const k = r.kart;
    Object.assign(k, {
      x: n.x,
      y: n.y,
      z: n.z,
      yaw: n.yaw,
      vx: n.vx,
      vy: n.vy,
      vz: n.vz,
      onGround: n.onGround,
      drifting: n.drifting,
      driftDir: n.driftDir || k.driftDir,
      driftCharge: n.driftCharge,
      boost: n.boost,
      spin: n.spin,
      steerVis: n.steer,
    });
    const p = this.track.project(k.x, k.y, k.z, k.hint);
    k.hint = p.index;
    k.s = p.s;
    k.d = p.d;
    k.wading = (k.onGround && this.world?.depth(p)) || 0;
    r.throttle = speedOf(k) > 1 ? 1 : 0;
  }

  /** Online: apply what the other device reported. Returns item events for sounds. */
  private applyNetEvents(): ItemEvent[] {
    const items: ItemEvent[] = [];
    const remote = (slot: number) => {
      const r = this.racers[slot];
      return r && r.setup.control === 'remote' ? r : null;
    };
    const id = (slot: number) => this.racers[slot]?.setup.id ?? '';
    for (const e of this.net!.poll() as RaceEvent[]) {
      if (e.t === 'progress') {
        const r = remote(e.slot);
        if (r && !r.progress.finished) {
          const p = r.progress;
          if (e.lap === p.lap + 1) {
            // A line crossing: keep lap times as seen here (needed if we take the kart over).
            if (p.lap >= 1) {
              const lapTime = this.raceTime - p.lapStart;
              p.lapTimes.push(lapTime);
              p.bestLap = p.bestLap === null ? lapTime : Math.min(p.bestLap, lapTime);
            }
            p.lapStart = this.raceTime;
          } else if (e.lap === p.lap - 1 && p.lapTimes.length) {
            // Reversed back over the line.
            p.lapStart -= p.lapTimes.pop()!;
            p.bestLap = p.lapTimes.length ? Math.min(...p.lapTimes) : null;
          }
          p.lap = e.lap;
          p.cp = e.cp;
        }
      } else if (e.t === 'finish') {
        const r = remote(e.slot);
        if (r) {
          Object.assign(r.progress, {
            finished: true,
            finishTime: e.time,
            bestLap: e.bestLap,
            lap: this.laps + 1,
            cp: 0,
          });
        }
      } else if (e.t === 'results') {
        if (this.net!.role === 'guest' && this.phase !== 'results') this.showOnlineResults(e.rows);
      } else if (isItemEvent(e)) {
        // Only the device simulating a kart reports about it.
        const subject = e.slot;
        if (!remote(subject)) continue;
        let re: RemoteItemEvent;
        if (e.t === 'item-pickup')
          re = { type: 'pickup', racer: id(subject), box: e.box, kind: e.kind };
        else if (e.t === 'item-use')
          re = {
            type: 'use',
            racer: id(subject),
            kind: e.kind,
            id: e.id,
            x: e.x,
            y: e.y,
            z: e.z,
            target: e.target === null ? null : id(e.target),
          };
        else if (e.t === 'item-hit')
          re = { type: 'hit', racer: id(subject), by: e.by, owner: id(e.owner), id: e.id };
        else if (e.t === 'item-block')
          re = { type: 'block', racer: id(subject), by: e.by, owner: id(e.owner), id: e.id };
        else if (e.t === 'item-catch')
          re = { type: 'catch', racer: id(subject), id: e.id, left: e.left };
        else {
          const { x, y, z, yaw, vx, vz } = e;
          const spot = { x, y, z, yaw, vx, vz };
          re = { type: 'swap', racer: id(subject), owner: id(e.owner), id: e.id, ...spot };
        }
        const seen = this.items.applyRemote(re, this.raceTime);
        for (const x of seen) if (x.type === 'swap') this.swapped(x);
        items.push(...seen);
      }
    }
    return items;
  }

  /** Online: tell the other device about our karts' item pick-ups, uses and hits. */
  private sendItemEvents(events: readonly ItemEvent[]): void {
    const slotOf = (id: string) => this.racers.findIndex((r) => r.setup.id === id);
    for (const e of events) {
      const slot = slotOf(e.racer);
      if (slot < 0 || this.racers[slot].setup.control === 'remote') continue;
      if (e.type === 'pickup' || e.type === 'box') {
        this.net!.send({
          t: 'item-pickup',
          slot,
          box: e.box,
          kind: e.type === 'pickup' ? e.kind : null,
        });
      } else if (e.type === 'use') {
        const k = this.racers[slot].kart;
        this.net!.send({
          t: 'item-use',
          slot,
          kind: e.kind,
          id: e.id ?? 0,
          x: e.x ?? k.x,
          y: e.y ?? k.y,
          z: e.z ?? k.z,
          target: e.target ? Math.max(0, slotOf(e.target)) : null,
        });
      } else if (e.type === 'hit' && e.id !== undefined) {
        this.net!.send({ t: 'item-hit', slot, by: e.by, owner: slotOf(e.owner), id: e.id });
      } else if (e.type === 'block') {
        this.net!.send({ t: 'item-block', slot, by: e.by, owner: slotOf(e.owner), id: e.id });
      } else if (e.type === 'catch') {
        this.net!.send({ t: 'item-catch', slot, id: e.id, left: e.left });
      } else if (e.type === 'swap') {
        const { id, x, y, z, yaw, vx, vz } = e;
        const spot = { x, y, z, yaw, vx, vz };
        this.net!.send({ t: 'item-swap', slot, owner: slotOf(e.owner), id, ...spot });
      }
    }
  }

  /** Racer slots in finishing order. */
  private standingSlots(): number[] {
    return standings(
      this.racers.map((r, slot) => ({
        id: String(slot),
        distance: rankDistance(r),
        finishTime: r.progress.finishTime,
      })),
    ).map((x) => Number(x.id));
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
    return this.active.map((r) => {
      const pressed = inputs.get(r)?.item ?? false;
      const use = pressed && !r.itemHeld;
      r.itemHeld = pressed;
      return {
        id: r.setup.id,
        kart: r.kart,
        distance: r.progress.distance,
        use,
        hold: pressed,
        steer: inputs.get(r)?.steer ?? 0,
        bumped: r.bumped,
        finished: r.progress.finished,
        local: r.setup.control !== 'remote',
      };
    });
  }

  private aiContext(
    r: Racer,
    karts: KartState[],
    hazards: readonly { x: number; z: number }[],
  ): AiContext {
    const h = this.items.holding(r.setup.id);
    const me = this.active.map((o) => ({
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
      cond: this.road,
      threat: this.items.threat(r.setup.id, this.raceTime),
      item: h ? { kind: h.kind, ready: this.raceTime >= h.readyAt } : null,
      gapAhead: ahead ? ahead.distance - self.distance : null,
      gapBehind: behind,
    };
  }

  /** Solo, on a phone held upright: the race waits until it is turned. */
  private get upright(): boolean {
    return !this.net && !!this.touch?.upright;
  }

  /** The player has other things to do: pause (solo). A countdown just waits for a turned phone. */
  private stopFor(what: 'away' | 'upright'): void {
    if (this.net || this.paused || this.phase === 'results') return;
    if (what === 'away' || this.phase === 'racing') this.togglePause();
  }

  /** Called once per animation frame. */
  frame(elapsed: number): void {
    if (this.upright) this.stopFor('upright');
    // Online the race clock follows real time: after a long gap (e.g. the tab was hidden and
    // the browser stopped animating it), the time passes without simulation (the kart stood
    // still), so a hidden tab can't gain time.
    if (this.online && elapsed > MAX_FRAME) this.clock += elapsed - MAX_FRAME;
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
      r.view.setFade(this.fadeOf(r));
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
      r.view.setVisible(!r.gone && Math.hypot(p.x - cam.x, p.y + 0.6 - cam.y, p.z - cam.z) > 2.6);
    }
    this.updateGhost(alpha);
    this.sound?.frame(
      this.active.map((r) => this.audioRacer(r)),
      this.listener,
      this.paused,
    );
    const { world } = this;
    this.itemsView?.update(
      this.raceTime,
      this.visualTime,
      world ? (x, y, z) => this.riseSince(world, x, y, z) : undefined,
      this.active.map((r) => {
        const { position: p, rotation } = r.view.root;
        return { id: r.setup.id, x: p.x, y: p.y, z: p.z, yaw: rotation.y };
      }),
    );
    this.trackView.update(
      this.visualTime,
      this.active.map((r) => r.view.root.position),
      world,
      // The karts are drawn (1 - alpha) steps behind the simulation: so is the water.
      world ? world.time - (1 - alpha) * SIM_DT : 0,
    );
    const mood = this.trackView.mood();
    if (mood) this.lights.setMood(mood);
    if (world instanceof Sea) this.sound?.weather(world.weather);
    this.sound?.wings(this.trackView.startled(), this.listener);
    this.updateHud();
    this.rc.renderer.render(this.rc.scene, this.rc.camera);
  }

  /** Ghosts are seen through; a kart that nothing can hit just now flickers. */
  private fadeOf(r: Racer): number {
    const { ghost, shield } = this.items.effects(r.setup.id);
    const left = ghost - this.raceTime;
    if (left > 0) return left < 0.8 && Math.sin(this.visualTime * 30) > 0 ? 0.75 : 0.35;
    if (shield > this.raceTime && r.kart.spin <= 0)
      return Math.sin(this.visualTime * 28) > 0 ? 0.9 : 0.4;
    return 1;
  }

  /** How far the road has risen above something lying on it at (x, y, z). */
  private riseSince(world: World, x: number, y: number, z: number): number {
    const p = this.track.project(x, y, z);
    return world.moves(p) ? this.track.groundHeight(p) + world.lift(p) - y : 0;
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
      if (this.world) pose.y += this.riseSince(this.world, pose.x, pose.y, pose.z);
      this.ghostState ??= createKart(this.track, 0, 0, 0);
      this.ghostView.update(pose, this.ghostState, 0, 0, this.visualTime);
    }
  }

  private updateHud(): void {
    const pl = this.player;
    if (!pl) return;
    if (this.touch?.show(!this.input.padConnected, this.items.enabled))
      this.hud.placeItem(this.input.padConnected ? null : this.touch.itemButton);
    const order = standings(
      this.active.map((r) => ({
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
        racers: this.active.length,
        lap: pr.lap,
        laps: this.laps,
        raceTime: pr.finishTime ?? this.raceTime,
        lapTimes: pr.lapTimes,
        currentLap: this.raceTime - pr.lapStart,
        bestLap: pr.bestLap,
        wrongWay: pr.wrongWay > 1,
        item: this.items.enabled ? this.hudItem(pl.setup.id) : undefined,
        threat: pr.finished ? null : this.items.threat(pl.setup.id, this.raceTime),
        record: this.tt ? (this.ttRecord ?? null) : undefined,
        finished: pr.finished,
        dots: [
          ...this.active.map((r) => ({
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

  /** Final standings as result rows (online: as decided by the host). */
  results(): ResultRow[] {
    if (this.finalRows) return this.finalRows;
    return standings(
      this.racers.map((r) => ({
        id: r.setup.id,
        distance: rankDistance(r),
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
    if (this.net) this.finalRows = this.results();
    this.phase = 'results';
    this.openResults();
  }

  /** The results screen (re-opened online if the friend disconnects while it is shown). */
  private openResults(): void {
    const notes = this.net
      ? this.netLost
        ? [{ text: t('mp.friendLeft') }]
        : []
      : this.recordNotes();
    this.openScreen({
      el: resultsOverlay(
        this.results(),
        {
          again: this.net ? undefined : () => this.reset(),
          rematch: this.online && this.opts.onRematch ? () => this.opts.onRematch!() : undefined,
          menu: () => this.quit(),
        },
        notes,
      ),
    });
  }

  /** Guest: show the host's results. */
  private showOnlineResults(rows: { slot: number; time: number | null; bestLap: number | null }[]) {
    this.finalRows = rows
      .filter((row) => this.racers[row.slot])
      .map((row) => {
        const r = this.racers[row.slot];
        return {
          name: r.setup.name,
          color: `#${r.setup.color.toString(16).padStart(6, '0')}`,
          time: row.time,
          bestLap: row.bestLap,
          isPlayer: r.setup.control === 'player',
        };
      });
    this.phase = 'results';
    this.openResults();
  }

  /** Leave the race (online: tell the other player). */
  private quit(): void {
    if (this.online) this.net!.send({ t: 'leave' });
    this.opts.onQuit();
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
    if (this.net) {
      // Online there's no pause: a "Leave race" overlay while the race goes on.
      if (this.screen) this.closeScreen();
      else
        this.openScreen(leaveOverlay({ stay: () => this.closeScreen(), leave: () => this.quit() }));
      return;
    }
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
    pos.y = Math.max(pos.y, this.track.groundHeight(pr) + (this.road?.lift(pr) ?? 0) + 0.8);
  }

  dispose(): void {
    this.net?.dispose();
    this.sound?.dispose();
    this.closeScreen();
    this.input.dispose();
    this.touch?.dispose();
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

type NetItemEvent = Extract<RaceEvent, { t: `item-${string}` }>;
function isItemEvent(e: RaceEvent): e is NetItemEvent {
  return e.t.startsWith('item-');
}

function isHuman(r: Racer): boolean {
  return r.setup.human ?? r.setup.control === 'player';
}

/** Distance for ranking: a disconnected player who hadn't finished goes last. */
function rankDistance(r: Racer): number {
  return r.gone && !r.progress.finished ? -Infinity : r.progress.distance;
}

/** A kart's state for the network. */
export function toNet(r: { kart: KartState }, slot: number): NetKart {
  const k = r.kart;
  return {
    slot,
    x: k.x,
    y: k.y,
    z: k.z,
    yaw: k.yaw,
    vx: k.vx,
    vy: k.vy,
    vz: k.vz,
    drifting: k.drifting,
    driftDir: k.drifting ? (k.driftDir < 0 ? -1 : 1) : 0,
    onGround: k.onGround,
    boost: k.boost,
    spin: k.spin,
    driftCharge: k.driftCharge,
    steer: Math.max(-1, Math.min(1, k.steerVis)),
  };
}
