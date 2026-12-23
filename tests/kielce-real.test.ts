// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getTrack, TRACK_IDS } from '../src/tracks';
import { LANDMARK_SITES, MAP, PLACES } from '../src/tracks/kielce-real/data';
import { KIELCE } from '../src/tracks/kielce-real/town';
import { buildTerrain } from '../src/tracks/real-town/terrain';
import { checkTown } from './real-town';

const t = getTrack('kielce-real');
const terrain = buildTerrain(t, KIELCE);
/** The road's centre at a place on the lap. */
const at = (place: keyof typeof PLACES) => t.pointAt(PLACES[place] * t.length, 0);
/** The nearest the race comes to a point, and where on the lap (fraction). */
const pass = (x: number, z: number) => {
  let best = { d: Infinity, f: 0 };
  for (let i = 0; i < t.n; i++) {
    const d = Math.hypot(t.px[i] - x, t.pz[i] - z);
    if (d < best.d) best = { d, f: t.sAt(i) / t.length };
  }
  return best;
};

describe('true-scale Kielce', () => {
  it('is the last track: one lap of about 8 km through the real city', () => {
    expect(TRACK_IDS[TRACK_IDS.length - 1]).toBe('kielce-real');
    expect(t.def.laps).toBe(1);
    expect(t.length).toBeGreaterThan(7800);
    expect(t.length).toBeLessThan(8200);
  });

  it('passes its places in driving order, all the way round', () => {
    const order = Object.values(PLACES);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const f of order) {
      expect(f).toBeGreaterThan(0);
      expect(f).toBeLessThan(1);
    }
  });

  it('keeps real distances: x east, z south, in metres from the Rynek', () => {
    // Sienkiewicza runs some 1.0–1.2 km to the station, nearly straight.
    const street = (PLACES.stationSquare - PLACES.sienkiewicza) * t.length;
    const line = Math.hypot(
      at('stationSquare').x - at('sienkiewicza').x,
      at('stationSquare').z - at('sienkiewicza').z,
    );
    expect(street).toBeGreaterThan(780);
    expect(street).toBeLessThan(1250);
    expect(line / street).toBeGreaterThan(0.95);
    // The station lies west of the Rynek, Słoneczne Wzgórze to its north-east.
    expect(at('stationSquare').x).toBeLessThan(-700);
    expect(at('school').x).toBeGreaterThan(1000);
    expect(at('school').z).toBeLessThan(-1400);
  });

  it('goes past everything it was asked to', () => {
    const near = (name: string, reach: number, from: number, to: number) => {
      const [x, z] = LANDMARK_SITES[name];
      const p = pass(x, z);
      expect(p.d, name).toBeLessThan(reach);
      expect(p.f, name).toBeGreaterThan(from);
      expect(p.f, name).toBeLessThan(to);
    };
    near('Dworzec PKP Kielce Główne', 80, PLACES.paderewskiego, PLACES.busFrom);
    near('Dach dworca', 100, PLACES.zelazna, PLACES.czarnowska);
    near('Galeria Korona', 140, PLACES.warszawska, PLACES.tysiaclecia);
    near('Galeria Echo', 200, PLACES.solidarnosci, PLACES.ixWiekow);
    // The race goes round the bus station, on three sides of it.
    const [x, z] = LANDMARK_SITES['Dach dworca'];
    const sides = new Set<number>();
    for (let i = 0; i < t.n; i++)
      if (Math.hypot(t.px[i] - x, t.pz[i] - z) < 130)
        sides.add(Math.floor(Math.atan2(t.pz[i] - z, t.px[i] - x) / (Math.PI / 2)));
    expect(sides.size).toBeGreaterThanOrEqual(3);
    // The town hall is right by the start; Plac Artystów is off Sienkiewicza.
    const hall = LANDMARK_SITES['Ratusz'];
    expect(pass(hall[0], hall[1]).d).toBeLessThan(70);
    expect(PLACES.artystow).toBeGreaterThan(PLACES.sienkiewicza);
    expect(PLACES.artystow).toBeLessThan(PLACES.bridgeFrom);
  });

  it('crosses the Silnica on its two bridges', () => {
    expect(Object.keys(KIELCE.bridges)).toHaveLength(2);
    for (const b of Object.values(KIELCE.bridges)) {
      let gap = 0;
      for (let f = b.from; f <= b.to; f += 0.0005) {
        const p = t.pointAt(f * t.length, 0);
        gap = Math.max(gap, p.y - terrain.heightAt(p.x, p.z));
      }
      expect(gap).toBeGreaterThan(1.5);
    }
  });

  it('shows the Świętokrzyskie hills where they stand', () => {
    const east = ['lysica', 'lysaGora', 'radostowa'].map((k) => MAP.horizon.peaks[k][0]);
    for (const a of east) expect(Math.cos(a)).toBeGreaterThan(0.8);
    expect(Math.sin(MAP.horizon.peaks.telegraf[0])).toBeGreaterThan(0.5);
    expect(Math.cos(MAP.horizon.peaks.karczowka[0])).toBeLessThan(-0.5);
  });
});

checkTown('Kielce', t, KIELCE, {
  title: 'Kielce Opus 5.6',
  gates: 0,
  trees: 12_000,
  lap: [300, 480],
});
