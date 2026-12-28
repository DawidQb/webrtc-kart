import * as THREE from 'three';

/**
 * The ground in squares of `side` metres, so that what the camera can't see of it is not drawn.
 * They share its corners, each has only its own triangles of it.
 */
export function tiles(mesh: THREE.Mesh, side: number): THREE.Mesh[] {
  const at = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.index!;
  const squares = new Map<string, number[]>();
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map((k) => index.getX(i + k));
    const middle = (of: (v: number) => number) => corners.reduce((sum, v) => sum + of(v), 0) / 3;
    const [x, z] = [middle((v) => at.getX(v)), middle((v) => at.getZ(v))];
    const key = `${Math.floor(x / side)},${Math.floor(z / side)}`;
    const square = squares.get(key);
    if (square) square.push(...corners);
    else squares.set(key, corners);
  }
  const p = new THREE.Vector3();
  return [...squares.values()].map((corners) => {
    const g = new THREE.BufferGeometry();
    g.attributes = mesh.geometry.attributes;
    g.setIndex(corners);
    // (Of its own corners: three.js would take all that it shares.)
    const box = (g.boundingBox = new THREE.Box3());
    for (const v of corners) box.expandByPoint(p.fromBufferAttribute(at, v));
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const tile = new THREE.Mesh(g, mesh.material);
    tile.name = mesh.name;
    tile.receiveShadow = mesh.receiveShadow;
    return tile;
  });
}
