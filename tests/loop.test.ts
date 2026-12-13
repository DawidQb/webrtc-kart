import { describe, expect, it, vi } from 'vitest';
import { FixedStepper, SIM_DT, startLoop } from '../src/game/loop';

describe('FixedStepper', () => {
  it('runs whole steps and returns the remainder as alpha', () => {
    const step = vi.fn();
    const s = new FixedStepper(step);
    const alpha = s.advance(SIM_DT * 2.5);
    expect(step).toHaveBeenCalledTimes(2);
    expect(alpha).toBeCloseTo(0.5);
  });

  it('caps very long frames to avoid a spiral of death', () => {
    const step = vi.fn();
    new FixedStepper(step).advance(10);
    expect(step.mock.calls.length).toBeLessThanOrEqual(Math.ceil(0.25 / SIM_DT));
  });

  it('ignores negative elapsed time', () => {
    const step = vi.fn();
    expect(new FixedStepper(step).advance(-1)).toBe(0);
    expect(step).not.toHaveBeenCalled();
  });
});

describe('startLoop', () => {
  it('passes elapsed seconds between frames and stops', () => {
    const cbs: ((t: number) => void)[] = [];
    const raf = (cb: (t: number) => void) => cbs.push(cb);
    const update = vi.fn();
    const stop = startLoop(update, raf);
    cbs.shift()!(1000);
    cbs.shift()!(1016);
    expect(update).toHaveBeenNthCalledWith(1, 0);
    expect(update.mock.calls[1][0]).toBeCloseTo(0.016);
    stop();
    cbs.shift()!(1032);
    expect(update).toHaveBeenCalledTimes(2);
  });
});
