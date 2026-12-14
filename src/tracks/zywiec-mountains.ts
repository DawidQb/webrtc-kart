import * as THREE from 'three';
import { buildPanorama, mast, peak, ridges, type Layer } from './panorama';

export type { Layer };

/**
 * The Beskid panorama round the Żywiec Basin: closed rings of mountain silhouettes beyond the
 * ground, each further one bluer and lighter in the haze, with low mist bands. They are drawn
 * in their own haze colours (no scene fog), so the layers read at any distance.
 *
 * Directions: angle θ = atan2(z - cz, x - cx), with north = -z and east = +x (the lake and the
 * dam are north of the town). Babia Góra stands to the south-east, Skrzyczne (with its
 * transmitter mast) to the west-south-west, the rounded Żar across the lake to the north-east.
 */

/** Centre of the panorama (the middle of the lap). */
export const PANORAMA = { cx: 40, cz: -90 };

const BABIA = Math.PI / 4; // south-east
const SKRZYCZNE = Math.PI - 0.35; // west-south-west
const ZAR = -Math.PI / 3; // north-east, across the lake

export const LAYERS: Layer[] = (() => {
  const near = ridges(11, 95, 40, 4);
  const mid = ridges(23, 150, 55, 5);
  const far = ridges(37, 210, 60, 4);
  const farthest = ridges(41, 250, 50, 3);
  return [
    {
      r: 1060,
      top: 0x4e5c56,
      foot: 0x9a8f78,
      height: (th) => near(th) + peak(th, ZAR, 70, 0.22),
    },
    {
      r: 1260,
      top: 0x5d6b80,
      foot: 0xa99f93,
      height: (th) => mid(th) + peak(th, SKRZYCZNE, 140, 0.16),
    },
    {
      r: 1470,
      top: 0x7a879e,
      foot: 0xbdb3a6,
      // Babia Góra: the broad, highest massif.
      height: (th) => far(th) + peak(th, BABIA, 230, 0.2) + peak(th, BABIA + 0.12, 60, 0.07),
    },
    {
      r: 1690,
      top: 0x9ea7ba,
      foot: 0xcfc4b6,
      height: (th) => farthest(th),
    },
  ];
})();

/** Where Skrzyczne's summit (and its mast) is. */
export function skrzyczneSummit(): { x: number; y: number; z: number } {
  const layer = LAYERS[1];
  // The highest point near the peak's direction.
  let best = SKRZYCZNE;
  for (let d = -0.1; d <= 0.1; d += 0.002) {
    if (layer.height(SKRZYCZNE + d) > layer.height(best)) best = SKRZYCZNE + d;
  }
  return {
    x: PANORAMA.cx + Math.cos(best) * layer.r,
    y: layer.height(best),
    z: PANORAMA.cz + Math.sin(best) * layer.r,
  };
}

export const BABIA_THETA = BABIA;
export const SKRZYCZNE_THETA = SKRZYCZNE;
export const ZAR_THETA = ZAR;

/** The mountain rings (one mesh, with Skrzyczne's mast) and the mist bands. */
export function buildMountains(): THREE.Group {
  return buildPanorama(PANORAMA, LAYERS, {
    mist: 0xf6dcb4,
    sunTheta: Math.PI, // the low western sun
    sunTint: 0xffe2b8,
    extra: (push, idx) => {
      // Skrzyczne's transmitter mast: a slim lattice tower in red and white.
      const top = skrzyczneSummit();
      mast(push, idx, top, 70, 3.2);
    },
  });
}
