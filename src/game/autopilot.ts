import type { KartInput, KartState } from './kart-physics';
import type { Track } from '../tracks/track';

/** Simple pure-pursuit driver that follows the centre line (used after finishing, and in tests). */
export function autopilot(k: KartState, t: Track, lookahead = 14, offset = 0): KartInput {
  const target = t.pointAt(k.s + lookahead, offset);
  const want = Math.atan2(target.x - k.x, target.z - k.z);
  let diff = want - k.yaw;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.5));
  return { throttle: Math.abs(diff) > 0.6 ? 0.3 : 1, brake: 0, steer, drift: false, item: false };
}
