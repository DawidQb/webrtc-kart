import * as THREE from 'three';
import { applyView, createRenderContext, type RenderContext } from './game/renderer';
import { drawsWithoutGpu } from './game/gpu';
import { startLoop } from './game/loop';
import { isTouchDevice } from './game/touch';
import { LAPS } from './game/race';
import { FreeCam } from './game/free-cam';
import { Lighting } from './game/lights';
import { autopilot } from './game/autopilot';
import { renderPortrait } from './game/driver-portraits';
import { pickDrivers, type DriverId } from './game/drivers';
import { KART_COLORS } from './game/kart-view';
import { MenuBackdrop } from './game/menu-backdrop';
import { RaceSession, type RacerSetup } from './game/session';
import { getTrack } from './tracks';
import { prepareTrack, trackReady } from './tracks/assets';
import { buildTrackView } from './tracks/track-mesh';
import { isTrackId, type TrackId } from './tracks/types';
import { getLang, t, type MessageKey } from './i18n';
import { getSettings, onSettingsChange } from './settings';
import { setPortraitRenderer } from './ui/driver-portrait';
import { noDrawing } from './ui/gpu-advice';
import { afterPaint, loadingScreen, showFailure, showProgress } from './ui/loading';
import { Menu, type MenuPage, type RaceChoice } from './ui/menu';
import { AudioEngine } from './audio/engine';
import { readConfig } from './config';
import { Connection } from './net/connection';
import { pickTransport, roomFromHash } from './net/signaling';
import type { NetApi } from './ui/multiplayer';
import type { PlayerInfo } from './net/link';
import { LinkRaceNet, type RaceNet } from './net/race-net';
import { mulberry32 } from './util/rng';
import { MusicPlayer } from './audio/music';
import { trackSong } from './audio/songs';

/** Who a bot is: the driver's own name. */
const bot = (driver: DriverId) => ({ name: t(`driver.${driver}` as MessageKey), driver });

/** Player + `count` bots, bots taking drivers and colours different from the player's. */
export function raceLineup(count: number, random: () => number = Math.random): RacerSetup[] {
  const s = getSettings();
  const others = KART_COLORS.map((_, i) => i).filter((i) => i !== s.color);
  return [
    {
      id: 'me',
      name: s.name || t('player.defaultName'),
      driver: s.driver,
      color: KART_COLORS[s.color],
      control: 'player',
    },
    ...pickDrivers(count, [s.driver], random).map((driver, i) => ({
      id: `bot${i + 1}`,
      ...bot(driver),
      color: KART_COLORS[others[i]],
      control: 'ai' as const,
    })),
  ];
}

/**
 * Online lineup, identical on both devices (given the same `random` sequence): slot 0 host,
 * 1 guest, 2–3 bots (simulated by the host). Bots take drivers and colours neither human uses.
 */
export function onlineLineup(
  role: 'host' | 'guest',
  me: PlayerInfo,
  friend: PlayerInfo,
  random: () => number,
): RacerSetup[] {
  const [host, guest] = role === 'host' ? [me, friend] : [friend, me];
  const free = KART_COLORS.map((_, i) => i).filter((i) => i !== host.color && i !== guest.color);
  const human = (p: PlayerInfo, slot: number, mine: boolean): RacerSetup => ({
    id: `s${slot}`,
    name: p.name,
    driver: p.driver,
    color: KART_COLORS[p.color],
    control: mine ? 'player' : 'remote',
    human: true,
  });
  return [
    human(host, 0, role === 'host'),
    human(guest, 1, role === 'guest'),
    ...pickDrivers(2, [host.driver, guest.driver], random).map((driver, i): RacerSetup => ({
      id: `s${i + 2}`,
      ...bot(driver),
      color: KART_COLORS[free[i]],
      control: role === 'host' ? 'ai' : 'remote',
    })),
  ];
}

/** App entry: mounts everything into `root` (no reliance on page markup). */
export function bootstrap(root: HTMLElement): void {
  const params = new URLSearchParams(location.search);
  // Played with the fingers (a phone, a tablet, or ?touch=1): on-screen controls, a HUD that leaves
  // room for the thumbs, lighter graphics.
  const touch = isTouchDevice(params.get('touch'));
  root.classList.toggle('touch', touch);
  let rc: RenderContext;
  try {
    rc = createRenderContext(root, touch, () => getSettings().graphics);
  } catch (e) {
    // Without a GPU some browsers don't draw at all.
    console.error(e);
    document.documentElement.lang = getLang();
    root.append(noDrawing());
    root.dataset.ready = 'true';
    return;
  }
  const noGpu = !touch && drawsWithoutGpu(rc.renderer.getContext());
  setPortraitRenderer((id) => renderPortrait(rc.renderer, id));
  const audio = new AudioEngine();
  audio.unlockOnInteraction();
  const music = new MusicPlayer(audio);
  music.start();
  document.documentElement.lang = getLang();

  // Dev aid: ?track=<id> overrides the track for ?cam and ?race.
  const trackArg = params.get('track');
  const trackParam: TrackId | null = isTrackId(trackArg) ? trackArg : null;
  // Dev aid: ?cam=x,y,z,yaw,pitch opens a free-fly track viewer.
  const camParam = params.get('cam');
  if (camParam) {
    void prepareTrack(trackParam ?? 'coastal').then(() => {
      freeViewer(rc, camParam, trackParam);
      root.dataset.ready = 'true';
    });
    return;
  }

  // Dev/test aids: ?laps=N shortens races, ?autoplay=1 lets the autopilot drive the player,
  // ?race=1 (or ?race=tt for Time Trial) skips the menu.
  const laps = Number(params.get('laps')) || undefined;
  const autoplay = params.get('autoplay') === '1';
  // ?simspeed=N (tests): N times more simulation per rendered frame, for slow CI machines.
  const simSpeed = Math.max(1, Math.min(8, Math.floor(Number(params.get('simspeed')) || 1)));

  // Online play: Supabase Broadcast for signaling when configured, else same-browser (dev).
  const config = readConfig();
  const { factory, local } = pickTransport(config, params.get('signal') === 'local');
  const netOpts = { transport: factory, iceServers: config.iceServers };
  const net: NetApi = {
    local,
    me: () => {
      const s = getSettings();
      return { name: s.name || t('player.defaultName'), driver: s.driver, color: s.color };
    },
    settings: () => {
      const s = getSettings();
      // ?laps=N (tests) on the host shortens online races too.
      return {
        track: s.track,
        powerUps: s.powerUps,
        difficulty: s.difficulty,
        laps: laps ?? getTrack(s.track).def.laps ?? LAPS,
      };
    },
    create: () => Connection.host(netOpts),
    join: (code) => Connection.join(code, netOpts),
    onStart: (start, lobby, rtt) => {
      // Both countdowns should begin together: the start message took ~rtt/2 to reach the guest.
      const wait = lobby.role === 'host' ? start.delay : Math.max(0, start.delay - (rtt ?? 0) / 2);
      showLoading(start.settings.track);
      setTimeout(() => {
        // Both devices draw the same bots, then the same grid and items, from the shared seed.
        const random = mulberry32(start.seed);
        // (Nobody can be ready in the lobby before the track is, so this rarely waits.)
        whenReady(start.settings.track, () =>
          buildRace(
            {
              mode: 'race',
              track: start.settings.track,
              difficulty: start.settings.difficulty,
              powerUps: start.settings.powerUps,
            },
            {
              racers: onlineLineup(lobby.role, lobby.me, lobby.friend!, random),
              net: new LinkRaceNet(lobby.link, lobby.role),
              random,
              laps: start.settings.laps,
              // Back to the lobby over the same connection; the host may change the settings.
              onRematch: () => {
                lobby.rematch();
                showMenu('multiplayer');
              },
            },
          ),
        );
      }, wait);
    },
  };

  let session: RaceSession | null = null;
  let menu: Menu | null = null;
  let backdrop: MenuBackdrop | null = null;
  let loading: HTMLElement | null = null;

  const showMenu = (page: MenuPage = 'main') => {
    session?.dispose();
    session = null;
    backdrop?.dispose();
    const s = getSettings();
    rc.begin?.('menu');
    backdrop = new MenuBackdrop(rc, 'coastal', KART_COLORS[s.color], s.driver);
    menu ??= new Menu({ startRace, net, touch, noGpu });
    menu.show(page);
    root.appendChild(menu.el);
    music.play('menu');
  };

  /** From the click on Start until the race's first frame has been drawn. */
  const showLoading = (track: TrackId) => {
    menu?.el.remove();
    backdrop?.dispose();
    backdrop = null;
    loading?.remove();
    loading = loadingScreen(track);
    root.appendChild(loading);
    music.play(trackSong(track));
  };

  /** Run `next` once the track's pictures are here (at once for tracks without any). */
  const whenReady = (track: TrackId, next: () => void) => {
    if (trackReady(track)) return next();
    const screen = loading;
    if (!screen) return;
    prepareTrack(track, (loaded, total) => showProgress(screen, loaded, total)).then(
      // (Unless the screen has gone in the meantime.)
      () => loading === screen && next(),
      () => {
        if (loading !== screen) return;
        const retry = () => {
          showLoading(track);
          whenReady(track, next);
        };
        showFailure(screen, retry, () => {
          loading?.remove();
          loading = null;
          showMenu();
        });
      },
    );
  };

  const startRace = (choice: RaceChoice) => {
    showLoading(choice.track);
    // Building a big track blocks the page for a moment: let the loading screen show first.
    whenReady(choice.track, () => afterPaint(() => buildRace(choice)));
  };

  const buildRace = (
    choice: RaceChoice,
    online?: {
      racers: RacerSetup[];
      net: RaceNet;
      random: () => number;
      laps: number;
      onRematch: () => void;
    },
  ) => {
    session?.dispose();
    rc.begin?.(choice.track);
    session = new RaceSession(root, rc, {
      trackId: choice.track,
      difficulty: choice.difficulty,
      powerUps: choice.powerUps,
      timeTrial: choice.mode === 'timeTrial',
      audio,
      touch,
      laps: online?.laps ?? laps,
      readInput: autoplay
        ? () => ({ ...autopilot(session!.player!.kart, session!.track), pause: false })
        : undefined,
      racers: online?.racers ?? raceLineup(choice.mode === 'timeTrial' ? 0 : 3),
      net: online?.net,
      onRematch: online?.onRematch,
      random: online?.random,
      onQuit: () => showMenu(),
    });
    session.simSpeed = simSpeed;
  };

  // The browser may take the GPU from a page for a while, above all on a phone. three.js then sends
  // everything there again, but for what a big track has let go of: that race is over.
  rc.renderer.domElement.addEventListener('webglcontextrestored', () => {
    let spent = false;
    rc.scene.traverse((o) => (spent ||= o.userData.spent === true));
    if (spent) showMenu();
  });

  let shown = getSettings();
  onSettingsChange((s) => {
    if (s.color !== shown.color || s.driver !== shown.driver)
      backdrop?.setKart(KART_COLORS[s.color], s.driver);
    if (s.graphics !== shown.graphics) rc.begin?.('menu');
    shown = s;
  });

  const raceParam = params.get('race');
  if (raceParam === '1' || raceParam === 'tt') {
    const s = getSettings();
    startRace({
      mode: raceParam === 'tt' ? 'timeTrial' : 'race',
      track: trackParam ?? s.track,
      difficulty: s.difficulty,
      powerUps: s.powerUps,
    });
  } else {
    showMenu();
    const room = roomFromHash(location.hash);
    if (room) {
      history.replaceState(null, '', location.pathname + location.search);
      menu!.joinRoom(room);
    }
  }
  // Dev aid: ?debug=1 exposes the running session for inspection.
  if (params.get('debug') === '1') {
    audio.log = [];
    (window as unknown as { __audio: AudioEngine }).__audio = audio;
    (window as unknown as { __session: () => RaceSession | null }).__session = () => session;
  }
  // Test aid: ?nobackdrop=1 skips rendering the menu's 3D backdrop (cheap pages for
  // multi-tab network tests on software WebGL).
  const drawBackdrop = params.get('nobackdrop') !== '1';
  startLoop((elapsed) => {
    rc.adapt?.(elapsed);
    if (session) {
      session.frame(elapsed);
      // The first frame (slow: it prepares the shaders) is ready to be seen.
      loading?.remove();
      loading = null;
    } else if (drawBackdrop) backdrop?.frame(elapsed);
  });
  root.dataset.ready = 'true';
}

function freeViewer(rc: RenderContext, camParam: string, trackId: TrackId | null): void {
  const track = getTrack(trackId ?? 'coastal');
  const view = buildTrackView(track, rc.scene);
  applyView(rc, track.def.theme);
  const lights = new Lighting(rc.scene, track.def.theme);
  const cam = new FreeCam(rc.camera, rc.renderer.domElement);
  const [x, y, z, yaw, pitch] = camParam.split(',').map(Number);
  cam.lookFrom(new THREE.Vector3(x, y, z), yaw, pitch);
  let time = 0;
  startLoop((dt) => {
    time += dt;
    cam.update(dt);
    view.update(time);
    lights.focus(rc.camera.position);
    rc.renderer.render(rc.scene, rc.camera);
  });
}
