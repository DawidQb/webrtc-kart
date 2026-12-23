import { mulberry32 } from '../../util/rng';
import { beam, type Masonry } from '../real-town/masonry';
import { bench, parasol } from '../real-town/street';
import type { RealTerrain } from '../real-town/terrain';

/** The Rynek's furniture: parasols, benches, bright flower tubs and five-armed lamps. */
export function square(m: Masonry, terrain: RealTerrain): void {
  const y = (x: number, z: number) => terrain.heightAt(x, z);
  m.goto(5, -55, true);
  // Café parasols over tables, along the north edge.
  for (const [x, z] of [
    [2, -73],
    [-2, -71],
    [6, -72],
    [-6, -32],
    [-2, -31],
    [2, -30],
    [6, -30],
    [10, -31],
  ]) {
    parasol(m, x, y(x, z), z);
  }
  for (const [x, z, a] of [
    [-9, -58, 1.57],
    [-10, -50, 1.57],
    [5, -67, 0.2],
    [10, -60, 1.57],
    [4, -38, 0.1],
  ]) {
    bench(m, x, y(x, z), z, a);
  }
  [0xd8342f, 0xf0c22c, 0x3f9b46, 0xe8762b, 0xd8342f, 0xf0c22c].forEach((hex, i) => {
    const [x, z] = [-3 + (i % 3) * 1.7, i < 3 ? -47.5 : -65];
    const g = y(x, z);
    m.box(x, g, z, [0.95, 1, 0.95], 0.4 * i, 'plaster', hex);
    m.box(x, g + 1, z, [1.1, 0.5, 1.1], i, 'bitumen', 0x5d8a3c, 1);
  });
  // Cast-iron lamps with four lanterns on arms and one on top.
  for (const [x, z] of [
    [-8, -64],
    [9, -66],
    [14, -41],
    [-10, -40],
  ]) {
    const g = y(x, z);
    const iron = 0x1f2426;
    m.box(x, g, z, [0.5, 0.7, 0.5], 0, 'sheet', iron);
    m.box(x, g + 0.7, z, [0.16, 4.6, 0.16], 0, 'sheet', iron);
    for (const [dx, dz, h] of [
      [0.9, 0, 4],
      [-0.9, 0, 4],
      [0, 0.9, 4],
      [0, -0.9, 4],
      [0, 0, 5.2],
    ]) {
      if (dx || dz) beam(m, [x, g + 4.6, z], [x + dx, g + h, z + dz], [0.07, 0.07], 'sheet', iron);
      m.box(x + dx, g + h, z + dz, [0.32, 0.5, 0.32], 0, 'plaster', 0xf7f1dc);
      m.box(x + dx, g + h + 0.5, z + dz, [0.44, 0.14, 0.44], 0, 'sheet', iron);
    }
  }
}

/** The island of the Rybarski roundabout: a low planted mound. */
export function rondo(m: Masonry, terrain: RealTerrain): void {
  const rnd = mulberry32(1945);
  const [x, z] = [479, 976];
  const y = terrain.heightAt(x, z);
  m.goto(x, z);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    m.box(
      x + Math.cos(a) * 7,
      y - 0.4,
      z + Math.sin(a) * 7,
      [0.5, 0.85, 3.2],
      a,
      'concrete',
      0xd2cfc6,
    );
  }
  for (let k = 0; k < 60; k++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * 6.2;
    const tone = [0xb8323c, 0xe2b93b, 0x4e7a35, 0x3f6a2f, 0xd9d3e4][Math.floor(rnd() * 5)];
    m.box(
      x + Math.cos(a) * r,
      y - 0.2,
      z + Math.sin(a) * r,
      [0.9, 0.7 + (6 - r) * 0.12, 0.9],
      rnd() * 3,
      'bitumen',
      tone,
      2,
    );
  }
}
