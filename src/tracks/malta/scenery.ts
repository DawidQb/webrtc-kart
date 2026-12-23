import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { Kit } from '../kit';
import type { Track, World } from '../track';
import { flat, type Mood } from '../track-mesh';
import { Day, moodAt } from './day';
import { across, beside, rows, type Frontage, type Site } from './houses';
import { buildLand, landMesh, roads, Water } from './land';
import { AzureWindow, Fireworks, Fleet, Gulls, roadside, Salute } from './life';
import { sights } from './sights';

type Disposable = { dispose(): void };

/** How often the light is changed during a race: in this many steps from morning to night. */
const STEPS = 420;

/** Streets of houses, by lap distance. */
function frontages(t: Track, at: Day['at']): Frontage[] {
  const L = t.length;
  const both = (f: Omit<Frontage, 'side'>): Frontage[] => [
    { ...f, side: 1 },
    { ...f, side: -1 },
  ];
  return [
    // Valletta: tall and close together.
    { from: 62, to: 92, side: 1, floors: [3, 4], balconies: 0.8 },
    ...both({ from: 92, to: 168, floors: [3, 5], balconies: 0.85 }),
    // The left side stops at the square before the cathedral.
    { from: 168, to: 196, side: -1, floors: [3, 5], balconies: 0.85 },
    { from: 196, to: 330, side: -1, floors: [3, 4], balconies: 0.7 },
    { from: 330, to: 545, side: -1, floors: [2, 4], gaps: 0.25 },
    // Marsaxlokk: low, along the quay.
    {
      from: at.marsaxlokk - 80,
      to: at.marsaxlokk + 105,
      side: -1,
      setback: 5,
      floors: [2, 3],
      gaps: 0.08,
    },
    // Mdina: silent, its balconies few.
    ...both({
      from: at.mdina - 18,
      to: at.mdina + 146,
      floors: [2, 3],
      balconies: 0.14,
      setback: 1.7,
    }),
    // Mosta, all round the church.
    { from: at.mosta - 118, to: at.mosta + 118, side: -1, floors: [2, 3], gaps: 0.1, setback: 2.6 },
    { from: at.mosta - 118, to: at.mosta - 62, side: 1, floors: [2, 3], setback: 2.6 },
    // Gozo: the harbour of Mġarr, Xagħra, Victoria.
    { from: at.ferry + 78, to: at.ferry + 128, side: -1, floors: [2, 3], gaps: 0.15, setback: 3 },
    { from: at.ggantija - 16, to: at.citadel - 82, side: 1, floors: [2, 2], gaps: 0.3, setback: 3 },
    {
      from: at.citadel + 74,
      to: at.citadel + 128,
      side: 1,
      floors: [2, 2],
      gaps: 0.25,
      setback: 3,
    },
    // St Julian's and Sliema: blocks of flats along the front.
    {
      from: at.julians - 104,
      to: at.julians + 40,
      side: -1,
      floors: [3, 5],
      setback: 3,
      balconies: 0.6,
    },
    {
      from: at.julians + 40,
      to: at.sliema + 84,
      side: -1,
      floors: [5, 8],
      setback: 4,
      storey: 3.1,
      flats: true,
      width: [9, 14],
      depth: 12,
    },
    // Floriana, before the gate.
    { from: L - 118, to: L - 66, side: 1, floors: [2, 3], setback: 3, gaps: 0.2 },
    { from: L - 118, to: L - 66, side: -1, floors: [2, 4], setback: 3, gaps: 0.1 },
  ];
}

/** The festa: pennants across the streets, long banners on poles, strings of bulbs. */
function festa(site: Site, at: Day['at']): void {
  const { k, lit, t, rnd } = site;
  const COLOURS = [0xcf142b, 0xf6c026, 0x1d4f91, 0xffffff, 0x7a2f8a, 0x1f8a5b];
  const w = t.wallOffset + 1.4;
  const string = (s: number, high: number, bulbs: boolean) =>
    across(site, s, () => {
      k.detail(() => {
        const n = 15;
        const sag = (u: number) => high - 1.3 * (1 - u * u);
        for (let i = 0; i < n; i++) {
          const u = ((i + 0.5) / n) * 2 - 1;
          const y = sag(u);
          if (bulbs) lit.box(0.26, 0.26, 0.26, COLOURS[(i * 5) % 4], u * w, y - 0.3);
          else
            k.slab(
              [
                [-0.42, 0],
                [0.42, 0],
                [0, -1.15],
              ],
              0.04,
              COLOURS[i % 6],
              u * w,
              y,
            );
          const next = Math.min(1, u + 2 / n);
          const [dx, dy] = [(next - u) * w, sag(next) - y];
          const g = new THREE.BoxGeometry(Math.hypot(dx, dy), 0.05, 0.05).rotateZ(
            Math.atan2(dy, dx),
          );
          k.add(g.translate(u * w + dx / 2, y + dy / 2, 0), 0x4a4036);
        }
      });
    });
  const poles = (s: number) => {
    for (const e of [-1, 1])
      beside(site, s, e * (t.wallOffset + 0.95), () => {
        k.cyl(0.09, 0.12, 8, 6, 0xf4eedd);
        k.add(new THREE.SphereGeometry(0.26, 7, 5).translate(0, 8.1, 0), 0xf6c026);
        const hex = COLOURS[Math.floor(rnd() * 6)];
        k.box(1.25, 4, 0.06, hex, 0.75, 3.6);
        k.box(1.25, 0.45, 0.08, 0xf6c026, 0.75, 3.6);
        k.box(0.5, 0.5, 0.09, 0xf6c026, 0.75, 5.5, 0, 0);
      });
  };
  for (let s = 98; s < 196; s += 13) string(s, 11.5, Math.floor(s / 13) % 2 === 1);
  for (let s = at.mosta - 60; s < at.mosta + 70; s += 21) poles(s);
  for (let s = at.mosta - 49; s < at.mosta + 70; s += 21) string(s, 8.2, true);
  for (let s = at.julians - 60; s < at.julians + 90; s += 25) string(s, 8.4, true);
  for (let s = at.sliema - 120; s < at.sliema + 80; s += 33) string(s, 8.4, true);
  for (let s = t.length - 60; s < t.length - 4; s += 18) poles(s);
  // Something for the strings to hang from where there are no houses.
  for (const [from, to, step] of [
    [at.mosta - 49, at.mosta + 70, 21],
    [at.julians - 60, at.julians + 90, 25],
    [at.sliema - 120, at.sliema + 80, 33],
  ])
    for (let s = from; s < to; s += step)
      for (const e of [-1, 1])
        beside(site, s, e * (w + 0.1), () => k.cyl(0.08, 0.12, 8.5, 6, 0x4b5a55));
  // Lanterns in the alleys of Mdina.
  for (let i = 0; i < 12; i++)
    beside(site, at.mdina + 8 + i * 13, (i % 2 ? 1 : -1) * (t.wallOffset + 0.6), () => {
      k.cyl(0.07, 0.07, 3.6, 5, 0x24211d);
      lit.box(0.5, 0.7, 0.5, 0xffd58a, 0, 3.6);
      k.pyramid(0.9, 0.9, 0.5, 0x24211d, 0, 4.3);
    });
  // Lamps along the sea front.
  for (let s = at.julians - 70; s < at.sliema + 130; s += 22)
    beside(site, s + 7, t.wallOffset + 0.75, () => {
      k.cyl(0.07, 0.11, 4.6, 6, 0x24413a);
      lit.add(new THREE.SphereGeometry(0.34, 7, 6).translate(0, 4.8, 0), 0xffe9b8);
    });
}

export function buildMaltaScenery(t: Track, group: THREE.Group, disposables: Disposable[]) {
  // In the menu nobody races: it is morning, and the Window stands.
  const own = new Day(t);
  const { at } = own;
  const terrain = buildLand(t);
  const site: Site = { t, terrain, k: new Kit(), lit: new Kit(), rnd: mulberry32(1565) };
  const { k, lit } = site;
  sights(
    site,
    Array.from({ length: 8 }, (_, i) => own.gun(i)),
  );
  const boxes = k.footprints.flatMap((f) => f.parts.filter((b) => b.max.x - b.min.x < 90));
  const cells = new Map<string, THREE.Box3[]>();
  const CELL = 24;
  const cell = (v: number) => Math.floor(v / CELL);
  for (const b of boxes)
    for (let a = cell(b.min.x - 6); a <= cell(b.max.x + 6); a++)
      for (let c = cell(b.min.z - 6); c <= cell(b.max.z + 6); c++) {
        const list = cells.get(`${a},${c}`);
        if (list) list.push(b);
        else cells.set(`${a},${c}`, [b]);
      }
  const taken = (x: number, z: number, by: number) =>
    (cells.get(`${cell(x)},${cell(z)}`) ?? []).some(
      (b) => x > b.min.x - by && x < b.max.x + by && z > b.min.z - by && z < b.max.z + by,
    );
  const homes = rows(site, frontages(t, at), taken);
  festa(site, at);

  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  const stone = k.buildSectors(flat(), 240);
  stone.name = 'buildings';
  const glow = lit.buildSectors(lamps, 240);
  glow.name = 'lamps';
  glow.traverse((o) => (o.castShadow = o.receiveShadow = false));

  const window = new AzureWindow(t, own);
  const water = new Water(terrain);
  const fleet = new Fleet(t, terrain, at);
  const gulls = new Gulls(t, at);
  const salute = new Salute(t, own);
  const fireworks = new Fireworks();
  const inHouse = (x: number, z: number, by: number) =>
    taken(x, z, by) || homes.some((h) => Math.hypot(h.x - x, h.z - z) < 6.5 + by);
  group.add(
    landMesh(t, terrain),
    roads(t),
    water.mesh,
    stone,
    glow,
    window.group,
    ...fleet.objects,
    ...roadside(t, terrain, at, inHouse, lamps),
    gulls.object,
    salute.object,
    fireworks.object,
  );
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry) return;
    disposables.push(m.geometry, ...[m.material].flat());
    if (o instanceof THREE.InstancedMesh) disposables.push(o);
  });

  let mood: Mood = moodAt(0);
  let known = -1;
  const update = (time: number, _?: unknown, world?: World | null, when?: number): void => {
    const day = world instanceof Day ? world : own;
    const now = day === own ? time : (when ?? day.time);
    water.update(now);
    fleet.update(now);
    gulls.update(now);
    window.show(day.falling(now));
    salute.update(now, day.salute);
    fireworks.update(now, day.show);
    const step = Math.round(day.progress * STEPS);
    if (step === known) return;
    known = step;
    const m = moodAt(step / STEPS);
    mood = m;
    lamps.color.setScalar(0.34 + 0.76 * m.lamps);
  };
  update(0);
  return { update, mood: () => mood };
}
