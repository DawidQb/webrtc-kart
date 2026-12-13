import * as THREE from 'three';
import { createRenderContext } from './game/renderer';
import { startLoop } from './game/loop';
import { FreeCam } from './game/free-cam';
import { Lighting } from './game/lights';
import { autopilot } from './game/autopilot';
import { KART_COLORS } from './game/kart-view';
import { RaceSession } from './game/session';
import { getTrack } from './tracks';
import { buildTrackView } from './tracks/track-mesh';
import { getLang, t } from './i18n';

/** App entry: mounts everything into `root` (no reliance on page markup). */
export function bootstrap(root: HTMLElement): void {
  const rc = createRenderContext(root);
  document.documentElement.lang = getLang();

  // Dev aid: ?cam=x,y,z,yaw,pitch opens a free-fly track viewer instead of a race.
  const camParam = new URLSearchParams(location.search).get('cam');
  if (camParam) {
    const track = getTrack('coastal');
    const view = buildTrackView(track, rc.scene);
    const lights = new Lighting(rc.scene);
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
    root.dataset.ready = 'true';
    return;
  }

  // Dev/test aids: ?laps=N shortens the race, ?autoplay=1 lets the autopilot drive the player.
  const params = new URLSearchParams(location.search);
  const laps = Number(params.get('laps')) || undefined;
  const autoplay = params.get('autoplay') === '1';

  let session: RaceSession | null = null;
  const startRace = () => {
    session?.dispose();
    // Until the menu (#8) and real AI (#9) exist: a race against 3 simple autopilot karts.
    const bot =
      (offset: number) =>
      (k: Parameters<typeof autopilot>[0], tr: Parameters<typeof autopilot>[1]) =>
        autopilot(k, tr, 14, offset);
    session = new RaceSession(root, rc, {
      trackId: 'coastal',
      laps,
      readInput: autoplay
        ? () => ({
            ...autopilot(session!.player!.kart, session!.track),
            pause: false,
          })
        : undefined,
      racers: [
        { id: 'me', name: t('player.defaultName'), color: KART_COLORS[0], control: 'player' },
        { id: 'b1', name: 'Bolek', color: KART_COLORS[1], control: 'ai', ai: bot(-3) },
        { id: 'b2', name: 'Zenek', color: KART_COLORS[2], control: 'ai', ai: bot(0) },
        { id: 'b3', name: 'Grażyna', color: KART_COLORS[3], control: 'ai', ai: bot(3) },
      ],
      onQuit: () => startRace(),
    });
  };
  startRace();
  startLoop((elapsed) => session?.frame(elapsed));
  root.dataset.ready = 'true';
}
