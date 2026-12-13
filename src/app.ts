import * as THREE from 'three';
import { createRenderContext } from './game/renderer';
import { FixedStepper, startLoop } from './game/loop';
import { FreeCam } from './game/free-cam';
import { Lighting } from './game/lights';
import { getTrack } from './tracks';
import { buildTrackView } from './tracks/track-mesh';
import { createLanguagePicker } from './ui/language-picker';
import { getLang } from './i18n';

/** App entry: mounts everything into `root` (no reliance on page markup). */
export function bootstrap(root: HTMLElement): void {
  const ctx = createRenderContext(root);
  const { scene, camera, renderer } = ctx;

  const track = getTrack('coastal');
  const view = buildTrackView(track, scene);
  const lights = new Lighting(scene, track.def.theme.night);

  // Debug free-fly camera until karts exist (#6).
  const cam = new FreeCam(camera, renderer.domElement);
  const start = track.pointAt(-25, 0);
  cam.lookFrom(new THREE.Vector3(start.x, start.y + 6, start.z), start.yaw, -0.15);
  // Dev aid: ?cam=x,y,z,yaw,pitch
  const camParam = new URLSearchParams(location.search).get('cam');
  if (camParam) {
    const [x, y, z, yaw, pitch] = camParam.split(',').map(Number);
    cam.lookFrom(new THREE.Vector3(x, y, z), yaw, pitch);
  }

  let time = 0;
  const stepper = new FixedStepper((dt) => {
    time += dt;
    cam.update(dt);
  });
  startLoop((elapsed) => {
    stepper.advance(elapsed);
    view.update(time);
    lights.focus(camera.position);
    renderer.render(scene, camera);
  });

  // Temporary home for the language picker until the main menu exists (#8).
  document.documentElement.lang = getLang();
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  const picker = createLanguagePicker();
  picker.el.style.cssText = 'position:absolute;top:1rem;right:1rem';
  overlay.appendChild(picker.el);
  root.appendChild(overlay);

  root.dataset.ready = 'true';
}
