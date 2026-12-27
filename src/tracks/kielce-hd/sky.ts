import * as THREE from 'three';
import type { KielceAssets } from './assets';

/** The sky's mean brightness on the screen's scale (its picture and its light have a mean of 1). */
export const SKYLIGHT = 0.42;

/** The photographed sky, on a dome that stays round the camera. */
export function hdSky(
  assets: KielceAssets | null,
  haze: THREE.Color,
): { mesh: THREE.Mesh; texture: THREE.Texture } {
  const texture = assets
    ? new THREE.Texture(assets.sky)
    : new THREE.DataTexture(new Uint8Array([110, 130, 150, 255]), 1, 1);
  texture.wrapS = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: { sky: { value: texture }, haze: { value: haze } },
    vertexShader: `varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
}`,
    // (The picture holds the upper half, from the zenith down, over a range of 6 with a gamma of 2.2.)
    fragmentShader: `uniform sampler2D sky;
uniform vec3 haze;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float up = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963;
  vec2 at = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, 1.0 - clamp(up, 0.004, 1.0));
  vec3 col = pow(textureLod(sky, at, 0.0).rgb, vec3(2.2)) * ${(6 * SKYLIGHT).toFixed(3)};
  // Bluer than the picture has it: its exposure was made for the sun.
  col = mix(vec3(dot(col, vec3(0.3, 0.6, 0.1))), col, 1.35);
  col = mix(haze, col, smoothstep(-0.01, 0.16, d.y));
  gl_FragColor = vec4(max(col, 0.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return { mesh, texture };
}

/** The same sky (without the sun's disc) as light from all round, or null without the pictures. */
export function hdLight(assets: KielceAssets | null): THREE.DataTexture | null {
  if (!assets) return null;
  const [w, h] = [256, 128];
  const data = new Uint16Array(w * h * 4);
  const { light } = assets;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      // (Pictures start at the top, textures at the bottom.)
      const i = ((h - 1 - y) * w + x) * 4;
      const k = 2 ** (light[i + 3] - 128) / 255;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) data[o + c] = THREE.DataUtils.toHalfFloat(light[i + c] * k);
      data[o + 3] = THREE.DataUtils.toHalfFloat(1);
    }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
