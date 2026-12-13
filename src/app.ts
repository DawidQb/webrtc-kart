import * as THREE from 'three';
import { createRenderContext } from './game/renderer';
import { FixedStepper, startLoop } from './game/loop';
import { createLanguagePicker } from './ui/language-picker';
import { getLang } from './i18n';

/** App entry: mounts everything into `root` (no reliance on page markup). */
export function bootstrap(root: HTMLElement): void {
  const ctx = createRenderContext(root);
  const { scene, camera, renderer } = ctx;
  scene.background = new THREE.Color(0x87ceeb);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x447744, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(10, 20, 10);
  scene.add(sun);

  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.MeshStandardMaterial({ color: 0xff5533, flatShading: true }),
  );
  scene.add(cube);
  camera.position.set(0, 3, 6);
  camera.lookAt(0, 0, 0);

  const stepper = new FixedStepper((dt) => {
    cube.rotation.y += dt;
    cube.rotation.x += dt * 0.5;
  });
  startLoop((elapsed) => {
    stepper.advance(elapsed);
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
