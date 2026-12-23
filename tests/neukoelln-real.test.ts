// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getTrack, TRACK_IDS } from '../src/tracks';
import { LANDMARK_SITES, MAP, PLACES } from '../src/tracks/neukoelln-real/data';
import { NEUKOELLN } from '../src/tracks/neukoelln-real/town';
import { checkTown } from './real-town';

const t = getTrack('neukoelln-real');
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

describe('true-scale Neukölln', () => {
  it('comes last of the true-scale towns: one lap of about 9 km through the real district', () => {
    expect(TRACK_IDS.indexOf('neukoelln-real')).toBe(TRACK_IDS.indexOf('kielce-real') + 1);
    expect(t.def.laps).toBe(1);
    expect(t.length).toBeGreaterThan(8800);
    expect(t.length).toBeLessThan(9300);
  });

  it('passes its places in driving order, all the way round', () => {
    const order = Object.values(PLACES);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const f of order) {
      expect(f).toBeGreaterThan(0);
      expect(f).toBeLessThan(1);
    }
  });

  it('gives each hand-picked façade to one building of the map', () => {
    const inside = (r: ArrayLike<number>, [x, z]: readonly [number, number]) => {
      let odd = false;
      const n = r.length / 2;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [ax, az, bx, bz] = [r[i * 2], r[i * 2 + 1], r[j * 2], r[j * 2 + 1]];
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
      }
      return odd;
    };
    const rings = MAP.buildings().map((b) => b.ring);
    for (const f of NEUKOELLN.facades!)
      expect(rings.filter((r) => inside(r, f.at)).length, String(f.at)).toBe(1);
  });

  it('starts on Hermannplatz, between the dancers and the houses', () => {
    // The square's real corner is the origin of the map.
    expect(Math.hypot(t.px[0], t.pz[0])).toBeLessThan(40);
    const dancers = pass(14, -32);
    expect(dancers.d).toBeGreaterThan(t.wallOffset + 2);
    expect(dancers.d).toBeLessThan(20);
    expect(dancers.f).toBeLessThan(PLACES.weser);
    const [x, z] = LANDMARK_SITES.Galeria;
    expect(pass(x, z).d).toBeLessThan(90);
  });

  it('turns from Reuterstraße into Sonnenallee at their real crossing', () => {
    const p = pass(300, 25);
    expect(p.d).toBeLessThan(12);
    expect(p.f).toBeGreaterThan(PLACES.reuterstr);
    expect(p.f).toBeLessThan(PLACES.sonnenallee);
    // It comes from the north and leaves to the south-east.
    const before = t.pointAt((p.f - 0.006) * t.length, 0);
    const after = t.pointAt((p.f + 0.02) * t.length, 0);
    expect(before.z).toBeLessThan(-15);
    expect(after.x).toBeGreaterThan(400);
    expect(after.z).toBeGreaterThan(70);
    // The corner house stands right beside it.
    const [x, z] = LANDMARK_SITES.Eckhaus;
    expect(pass(x, z).d).toBeLessThan(35);
    // Sonnenallee: over a kilometre and a half, straight as a ruler.
    const long = (PLACES.hertzberg - PLACES.sonnenallee) * t.length;
    expect(long).toBeGreaterThan(1500);
    const [a, b] = [at('sonnenallee'), at('hertzberg')];
    expect(Math.hypot(a.x - b.x, a.z - b.z) / long).toBeGreaterThan(0.99);
  });

  it('goes past its landmarks where they stand', () => {
    const near = (name: string, reach: number, from: number, to: number) => {
      const [x, z] = LANDMARK_SITES[name];
      const p = pass(x, z);
      expect(p.d, name).toBeLessThan(reach);
      expect(p.f, name).toBeGreaterThan(from);
      expect(p.f, name).toBeLessThan(to);
    };
    near('Bethlehemskirche', 60, PLACES.richardplatz, PLACES.kmPlatz);
    near('Rathaus Neukölln', 110, PLACES.altePost, PLACES.arcaden);
    near('Neukölln Arcaden', 80, PLACES.rathaus, PLACES.hermannstr);
    near('Genezarethkirche', 60, PLACES.platzFrom, PLACES.platzTo);
    near('Şehitlik-Moschee', 70, PLACES.columbia, PLACES.parkFrom);
  });

  it('drives the north runway of Tempelhofer Feld along its centre line', () => {
    const [a, b] = [at('runway'), at('runwayTo')];
    expect(a.x - b.x).toBeGreaterThan(250);
    // The surveyed line, 0.0715 off due west.
    for (const f of [0.1, 0.5, 0.9]) {
      const p = t.pointAt((PLACES.runway + (PLACES.runwayTo - PLACES.runway) * f) * t.length, 0);
      expect(Math.abs(p.z - (1241 - (p.x + 436) * 0.0716))).toBeLessThan(8);
    }
  });

  it('shows the television tower to the north, 4 km away', () => {
    expect(Object.keys(MAP.horizon.peaks)).toContain('fernsehturm');
    expect(Math.sin(MAP.horizon.peaks.fernsehturm[0])).toBeLessThan(-0.9);
    const top = Math.max(...NEUKOELLN.towers![0].parts.map((p) => p[1]));
    expect(top).toBeGreaterThan(360);
    expect(top).toBeLessThan(372);
  });
});

checkTown('Neukölln', t, NEUKOELLN, {
  title: 'Neukölln Opus 5.6',
  gates: 0,
  trees: 20_000,
  lap: [320, 560],
});
