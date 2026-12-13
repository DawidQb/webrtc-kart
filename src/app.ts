import * as THREE from 'three';
import { createRenderContext } from './game/renderer';
import { FixedStepper, startLoop } from './game/loop';
import { FreeCam } from './game/free-cam';
import { Lighting } from './game/lights';
import { ChaseCam } from './game/chase-cam';
import { InputManager } from './game/input';
import { createKart, lerpAngle, poseOf, speedOf, stepKart } from './game/kart-physics';
import { KART_COLORS, KartView } from './game/kart-view';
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

  // Free driving on the track until the race flow exists (#7).
  // Dev aid: ?s=<metres> spawns the kart further along the lap.
  const spawnS = Number(new URLSearchParams(location.search).get('s'));
  const slot = spawnS ? track.pointAt(spawnS, 0) : track.gridSlot(0);
  const kart = createKart(track, slot.x, slot.z, slot.yaw);
  const kartView = new KartView(KART_COLORS[0]);
  kartView.addTo(scene);
  const input = new InputManager();
  let camHint = -1;
  const chase = new ChaseCam(camera, undefined, undefined, (pos) => {
    // Keep the camera on our side of the barriers and above the ground.
    const pr = track.project(pos.x, pos.y, pos.z, camHint);
    camHint = pr.index;
    const max = track.wallOffset - 0.4;
    if (Math.abs(pr.d) > max) {
      const back = Math.abs(pr.d) - max;
      const side = Math.sign(pr.d);
      pos.x -= pr.tz * side * back;
      pos.z += pr.tx * side * back;
    }
    pos.y = Math.max(pos.y, track.groundHeight(pr) + 0.8);
  });
  chase.snap(kart.x, kart.y, kart.z, kart.yaw);

  // Dev aid: ?cam=x,y,z,yaw,pitch switches to a free-fly camera.
  const camParam = new URLSearchParams(location.search).get('cam');
  let freeCam: FreeCam | null = null;
  if (camParam) {
    const [x, y, z, yaw, pitch] = camParam.split(',').map(Number);
    freeCam = new FreeCam(camera, renderer.domElement);
    freeCam.lookFrom(new THREE.Vector3(x, y, z), yaw, pitch);
  }

  let time = 0;
  let prev = poseOf(kart);
  const stepper = new FixedStepper((dt) => {
    time += dt;
    prev = poseOf(kart);
    if (freeCam) freeCam.update(dt);
    else stepKart(kart, input.read(), track, dt);
  });
  startLoop((elapsed) => {
    const alpha = stepper.advance(elapsed);
    const pose = {
      x: prev.x + (kart.x - prev.x) * alpha,
      y: prev.y + (kart.y - prev.y) * alpha,
      z: prev.z + (kart.z - prev.z) * alpha,
      yaw: lerpAngle(prev.yaw, kart.yaw, alpha),
    };
    const speed = speedOf(kart);
    kartView.update(pose, kart, speed, elapsed, time);
    if (!freeCam) chase.update(pose.x, pose.y, pose.z, pose.yaw, speed, kart.boost > 0, elapsed);
    view.update(time);
    lights.focus(freeCam ? camera.position : kartView.root.position);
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
