import { applyView, type RenderContext } from './renderer';
import { getTrack } from '../tracks';
import { buildTrackView, type TrackView } from '../tracks/track-mesh';
import type { TrackId } from '../tracks/types';
import { createKart } from './kart-physics';
import type { DriverId } from './drivers';
import { KartView } from './kart-view';
import { Lighting } from './lights';
import * as THREE from 'three';

/** Slowly orbiting 3D view of a track with a parked kart, shown behind the menus. */
export class MenuBackdrop {
  private readonly view: TrackView;
  private readonly lights: Lighting;
  private kart: KartView;
  private readonly pose: { x: number; y: number; z: number; yaw: number };
  private readonly state: ReturnType<typeof createKart>;
  private time = 0;
  private readonly center: THREE.Vector3;

  constructor(
    private readonly rc: RenderContext,
    trackId: TrackId,
    color: number,
    driver: DriverId,
  ) {
    const track = getTrack(trackId);
    this.view = buildTrackView(track, rc.scene);
    applyView(rc.camera, track.def.theme);
    this.lights = new Lighting(rc.scene, track.def.theme);
    const p = track.gridSlot(0);
    const k = createKart(track, p.x, p.z, p.yaw, p.y);
    this.state = k;
    this.pose = { x: k.x, y: k.y, z: k.z, yaw: k.yaw };
    this.kart = this.makeKart(color, driver);
    this.center = new THREE.Vector3(k.x, k.y, k.z);
    this.lights.focus(this.center);
  }

  private makeKart(color: number, driver: DriverId): KartView {
    const v = new KartView(color, driver);
    v.addTo(this.rc.scene);
    v.update(this.pose, this.state, 0, 0, 0);
    return v;
  }

  /** Swap the parked kart (another driver or colour picked). */
  setKart(color: number, driver: DriverId): void {
    this.kart.removeFrom(this.rc.scene);
    this.kart.dispose();
    this.kart = this.makeKart(color, driver);
  }

  frame(elapsed: number): void {
    this.time += elapsed;
    const a = this.time * 0.12;
    const cam = this.rc.camera;
    cam.position.set(
      this.center.x + Math.sin(a) * 9,
      this.center.y + 3.2,
      this.center.z + Math.cos(a) * 9,
    );
    cam.lookAt(this.center.x, this.center.y + 0.8, this.center.z);
    if (cam.fov !== 60) {
      cam.fov = 60;
      cam.updateProjectionMatrix();
    }
    this.view.update(this.time);
    this.rc.renderer.render(this.rc.scene, cam);
  }

  dispose(): void {
    this.kart.removeFrom(this.rc.scene);
    this.kart.dispose();
    this.view.dispose();
    this.lights.dispose(this.rc.scene);
  }
}
