import type { Town } from '../real-town/spec';
import type { RealTerrain } from '../real-town/terrain';
import type { Track } from '../track';

/**
 * The height of what can be seen of the ground near the lap: of the pavement or the verge that
 * the road is built with, else of the land. (On a bridge, beyond its railing, that is the river
 * bank below.)
 */
export function groundUnder(
  t: Track,
  town: Town,
  terrain: RealTerrain,
): (x: number, z: number) => number {
  return (x, z) => {
    const land = terrain.heightAt(x, z);
    const { s, d } = t.project(x, land, z);
    const road = t.pointAt(s, d);
    const own = Math.abs(d) - t.wallOffset;
    // (Further off, or past the end of a bend, the place is not beside the road.)
    if (own > 6 || Math.hypot(road.x - x, road.z - z) > 0.5) return land;
    const f = s / t.length;
    const section = town.sections.find((v) => f >= v.from && f < v.to);
    const side = Array.isArray(section?.side) ? section.side[d > 0 ? 0 : 1] : section?.side;
    if (side === 'deck') return own < 0.25 ? road.y + 0.08 : land;
    if (side === 'verge')
      return Math.max(land, road.y - (own < 1.6 ? 0.03 : 0.03 + (own - 1.6) * 0.164));
    return own < 3.2 ? Math.max(land, road.y + 0.058) : land;
  };
}
