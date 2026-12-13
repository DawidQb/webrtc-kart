import { describe, expect, it } from 'vitest';
import { mapInput } from '../src/game/input';

const keys = (...k: string[]) => ({ keys: new Set(k), pad: null });
const btn = (pressed = false, value = pressed ? 1 : 0) => ({ pressed, value });
function pad(
  axes: number[] = [0, 0],
  pressedIdx: number[] = [],
  values: Record<number, number> = {},
) {
  return {
    keys: new Set<string>(),
    pad: {
      axes,
      buttons: Array.from({ length: 17 }, (_, i) =>
        btn(pressedIdx.includes(i), values[i] ?? (pressedIdx.includes(i) ? 1 : 0)),
      ),
    },
  };
}

describe('keyboard mapping', () => {
  it('WASD and arrows', () => {
    expect(mapInput(keys('KeyW')).throttle).toBe(1);
    expect(mapInput(keys('ArrowUp')).throttle).toBe(1);
    expect(mapInput(keys('KeyS')).brake).toBe(1);
    expect(mapInput(keys('KeyA')).steer).toBe(1);
    expect(mapInput(keys('ArrowRight')).steer).toBe(-1);
    expect(mapInput(keys('KeyA', 'KeyD')).steer).toBe(0);
  });

  it('drift, item and pause keys', () => {
    expect(mapInput(keys('Space')).drift).toBe(true);
    expect(mapInput(keys('ShiftLeft')).item).toBe(true);
    expect(mapInput(keys('KeyE')).item).toBe(true);
    expect(mapInput(keys('Escape')).pause).toBe(true);
    expect(mapInput(keys())).toEqual({
      throttle: 0,
      brake: 0,
      steer: 0,
      drift: false,
      item: false,
      pause: false,
    });
  });
});

describe('gamepad mapping', () => {
  it('A / RT throttle, B / LT brake', () => {
    expect(mapInput(pad([0, 0], [0])).throttle).toBe(1);
    expect(mapInput(pad([0, 0], [], { 7: 0.5 })).throttle).toBe(0.5);
    expect(mapInput(pad([0, 0], [1])).brake).toBe(1);
    expect(mapInput(pad([0, 0], [], { 6: 0.25 })).brake).toBe(0.25);
  });

  it('left stick steers (left = positive) with a deadzone', () => {
    expect(mapInput(pad([-1, 0])).steer).toBeCloseTo(1);
    expect(mapInput(pad([1, 0])).steer).toBeCloseTo(-1);
    expect(mapInput(pad([0.1, 0])).steer).toBe(0);
    expect(mapInput(pad([-0.575, 0])).steer).toBeCloseTo(0.5);
  });

  it('d-pad steers, RB drifts, X/LB use item, Start pauses', () => {
    expect(mapInput(pad([0, 0], [14])).steer).toBe(1);
    expect(mapInput(pad([0, 0], [15])).steer).toBe(-1);
    expect(mapInput(pad([0, 0], [5])).drift).toBe(true);
    expect(mapInput(pad([0, 0], [2])).item).toBe(true);
    expect(mapInput(pad([0, 0], [4])).item).toBe(true);
    expect(mapInput(pad([0, 0], [9])).pause).toBe(true);
  });
});
