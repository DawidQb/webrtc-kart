// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getTrack } from '../src/tracks';
import { buildTerrain } from '../src/tracks/real-town/terrain';
import { MAP, PLACES } from '../src/tracks/zywiec-real/data';
import { ZYWIEC } from '../src/tracks/zywiec-real/town';
import { checkTown } from './real-town';

const t = getTrack('zywiec-real');
const terrain = buildTerrain(t, ZYWIEC);
/** The road's centre at a place on the lap. */
const at = (place: keyof typeof PLACES) => t.pointAt(PLACES[place] * t.length, 0);

describe('true-scale Żywiec', () => {
  it('is one lap of about 5.3 km through the real town', () => {
    expect(t.def.laps).toBe(1);
    expect(t.length).toBeGreaterThan(5000);
    expect(t.length).toBeLessThan(5600);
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
    const dist = (a: keyof typeof PLACES, b: keyof typeof PLACES) =>
      Math.hypot(at(a).x - at(b).x, at(a).z - at(b).z);
    // The Rynek is some 1.55 km from the Sporysz bridge and 1.2 km from the amphitheatre.
    expect(dist('rynekTo', 'bridgeFrom')).toBeGreaterThan(1400);
    expect(dist('rynekTo', 'bridgeFrom')).toBeLessThan(1700);
    expect(dist('rynekTo', 'amfiteatr')).toBeGreaterThan(1000);
    expect(dist('rynekTo', 'amfiteatr')).toBeLessThan(1300);
    // Sporysz lies to the south-east, the castle to the west of the Rynek.
    expect(at('sporyskaTo').x).toBeGreaterThan(600);
    expect(at('sporyskaTo').z).toBeGreaterThan(1300);
    expect(at('castleGarden').x).toBeLessThan(-150);
  });

  it('climbs Grojec: the high point of the lap, well above the river', () => {
    const y = Array.from(t.py);
    const top = y.indexOf(Math.max(...y));
    const f = t.sAt(top) / t.length;
    expect(f).toBeGreaterThan(PLACES.grojec);
    expect(f).toBeLessThan(PLACES.amfiteatr);
    expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(20);
  });

  it('crosses the Koszarawa twice, high above the water', () => {
    const rivers = MAP.water().filter((w) => w.kind === 'river');
    for (const b of Object.values(ZYWIEC.bridges)) {
      const p = t.pointAt(((b.from + b.to) / 2) * t.length, 0);
      let best = Infinity;
      let level = 0;
      for (const w of rivers)
        for (let i = 0; i < w.y.length; i++) {
          const d = Math.hypot(w.outline[i * 2] - p.x, w.outline[i * 2 + 1] - p.z);
          if (d < best) [best, level] = [d, w.y[i]];
        }
      expect(best).toBeLessThan(60);
      expect(p.y).toBeGreaterThan(level + 3);
      expect(terrain.heightAt(p.x, p.z)).toBeLessThan(p.y - 2.5);
    }
  });

  it('shows the Beskids where they stand', () => {
    const angle = MAP.horizonAngles();
    // Skrzyczne to the west, Żar to the north, Pilsko to the south, Babia Góra south-east.
    const [w, n, s, e] = ['skrzyczne', 'zar', 'pilsko', 'babia'].map(
      (k) => MAP.horizon.peaks[k][0],
    );
    expect(Math.cos(w)).toBeLessThan(-0.9);
    expect(Math.sin(n)).toBeLessThan(-0.9);
    expect(Math.sin(s)).toBeGreaterThan(0.8);
    expect(Math.cos(e)).toBeGreaterThan(0.8);
    expect(angle).toHaveLength(MAP.horizon.az * MAP.horizon.radii.length);
    // The highest summits stand 3–6° above the horizon.
    expect(Math.max(...angle)).toBeGreaterThan(0.05);
    expect(Math.max(...angle)).toBeLessThan(0.12);
  });
});

checkTown('Żywiec', t, ZYWIEC, {
  title: 'Żywiec Opus 5.6',
  gates: 1,
  trees: 20_000,
  lap: [210, 300],
});
