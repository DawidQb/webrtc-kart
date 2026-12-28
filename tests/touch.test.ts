// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputManager, mapInput } from '../src/game/input';
import { followAnchor, isTouchDevice, steerCurve, TouchInput } from '../src/game/touch';
import { TouchControls } from '../src/ui/touch-controls';

afterEach(() => vi.unstubAllGlobals());

describe('steering with a thumb', () => {
  it('right is negative, full lock at the end, nothing near the middle', () => {
    expect(steerCurve(0)).toBe(0);
    expect(steerCurve(0.05)).toBe(0);
    expect(steerCurve(1)).toBe(-1);
    expect(steerCurve(-1)).toBe(1);
    expect(steerCurve(-3)).toBe(1);
  });

  it('is finer near the middle than at the end, and always grows', () => {
    const at = (x: number) => -steerCurve(x);
    expect(at(0.5)).toBeLessThan(0.45);
    for (let x = 0.1; x < 1; x += 0.1) expect(at(x + 0.05)).toBeGreaterThan(at(x));
  });

  it('the middle follows a finger past the end, so turning back works at once', () => {
    expect(followAnchor(100, 130, 50)).toBe(100);
    expect(followAnchor(100, 220, 50)).toBe(170);
    expect(followAnchor(100, 0, 50)).toBe(50);
  });
});

describe('TouchInput', () => {
  it('a tap shorter than a frame is still seen exactly once', () => {
    const t = new TouchInput();
    t.press('item');
    t.release('item');
    expect(t.read().item).toBe(true);
    expect(t.read().item).toBe(false);
  });

  it('a drift pressed before the turn waits for it, then holds until let go', () => {
    const t = new TouchInput();
    t.press('drift');
    expect(t.read().drift).toBe(false);
    t.steer(-1);
    expect(t.read().drift).toBe(true);
    t.steer(0); // straightening up doesn't end it
    expect(t.read().drift).toBe(true);
    t.release('drift');
    expect(t.read().drift).toBe(false);
  });
});

describe('touch in the input mapping', () => {
  const none = { steer: 0, drift: false, brake: false, item: false };
  const map = (touch: Partial<typeof none>, keys: string[] = []) =>
    mapInput({ keys: new Set(keys), pad: null, touch: { ...none, ...touch } });

  it('accelerates by itself, except while braking', () => {
    expect(map({})).toMatchObject({ throttle: 1, brake: 0 });
    expect(map({ brake: true })).toMatchObject({ throttle: 0, brake: 1 });
    expect(map({}, ['KeyS'])).toMatchObject({ throttle: 0, brake: 1 });
  });

  it('passes on steering, drift and the power-up', () => {
    expect(map({ steer: -0.4, drift: true, item: true })).toMatchObject({
      steer: -0.4,
      drift: true,
      item: true,
    });
  });

  it('a connected gamepad takes over, its throttle included', () => {
    const pad = {
      connected: true,
      axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] });
    const im = new InputManager(window, new TouchInput());
    expect(im.read().throttle).toBe(0);
    expect(im.padConnected).toBe(true);
    pad.connected = false;
    expect(im.read().throttle).toBe(1);
    expect(im.padConnected).toBe(false);
    im.dispose();
  });
});

describe('isTouchDevice', () => {
  it('asks the browser, unless ?touch= says otherwise', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(isTouchDevice()).toBe(true);
    expect(isTouchDevice('0')).toBe(false);
    vi.stubGlobal('matchMedia', undefined);
    expect(isTouchDevice()).toBe(false);
    expect(isTouchDevice('1')).toBe(true);
  });
});

describe('TouchControls', () => {
  const make = () => {
    const input = new TouchInput();
    const cb = { pause: vi.fn(), quit: vi.fn(), hidden: vi.fn() };
    const c = new TouchControls(input, cb);
    document.body.append(...c.els);
    const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
    const send = (sel: string, type: string, pointerId: number, clientX = 0) =>
      $(sel).dispatchEvent(
        new PointerEvent(type, { pointerId, clientX, pointerType: 'touch', bubbles: true }),
      );
    return { input, cb, c, $, send };
  };

  it('steers from wherever the thumb came down, and lets go with it', () => {
    const { input, c, send } = make();
    send('.touch-steer', 'pointerdown', 1, 200);
    expect(input.read().steer).toBe(0);
    send('.touch-steer', 'pointermove', 1, 260);
    expect(input.read().steer).toBe(-1);
    send('.touch-steer', 'pointermove', 1, 206); // back over the (moved) middle
    expect(input.read().steer).toBe(0);
    send('.touch-steer', 'pointermove', 1, 170);
    expect(input.read().steer).toBeGreaterThan(0.3);
    send('.touch-steer', 'pointermove', 2, 400); // another finger
    expect(input.read().steer).toBeGreaterThan(0.3);
    send('.touch-steer', 'pointerup', 1);
    expect(input.read().steer).toBe(0);
    c.dispose();
  });

  it('two thumbs at once: a drift in a bend, then the power-up', () => {
    const { input, c, send } = make();
    send('.touch-steer', 'pointerdown', 1, 200);
    send('.touch-steer', 'pointermove', 1, 150);
    send('.touch-drift', 'pointerdown', 2);
    expect(input.read()).toMatchObject({ drift: true, item: false });
    send('.touch-drift', 'pointerup', 2);
    send('.touch-item', 'pointerdown', 3);
    expect(input.read()).toMatchObject({ drift: false, item: true });
    expect(input.read().steer).toBeGreaterThan(0.5);
    c.dispose();
  });

  it('lets go of everything when the page goes out of sight', () => {
    const { input, cb, c, send } = make();
    send('.touch-steer', 'pointerdown', 1, 200);
    send('.touch-steer', 'pointermove', 1, 100);
    send('.touch-brake', 'pointerdown', 2);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    hidden.mockRestore();
    expect(cb.hidden).toHaveBeenCalledTimes(1);
    expect(input.read()).toEqual({ steer: 0, drift: false, brake: false, item: false });
    expect(document.querySelector('.down')).toBeNull();
    c.dispose();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cb.hidden).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.touch-controls')).toBeNull();
  });

  it('the pause button pauses, and the thumbs make way for a gamepad', () => {
    const { cb, c, $, send } = make();
    send('.touch-pause', 'pointerdown', 1);
    expect(cb.pause).toHaveBeenCalledTimes(1);
    expect(c.show(true, true)).toBe(true);
    expect(c.show(true, true)).toBe(false);
    expect(c.show(false, true)).toBe(true);
    expect($('.touch-controls').classList.contains('pad')).toBe(true);
    c.dispose();
  });
});
