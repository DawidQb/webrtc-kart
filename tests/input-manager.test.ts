// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { InputManager } from '../src/game/input';

const key = (type: 'keydown' | 'keyup', code: string) =>
  window.dispatchEvent(new KeyboardEvent(type, { code }));

describe('InputManager', () => {
  it('reports held keys', () => {
    const im = new InputManager();
    key('keydown', 'KeyW');
    expect(im.read().throttle).toBe(1);
    expect(im.read().throttle).toBe(1);
    key('keyup', 'KeyW');
    expect(im.read().throttle).toBe(0);
    im.dispose();
  });

  it('a tap shorter than one frame is still seen exactly once', () => {
    const im = new InputManager();
    key('keydown', 'Escape');
    key('keyup', 'Escape');
    expect(im.read().pause).toBe(true);
    expect(im.read().pause).toBe(false);
    im.dispose();
  });

  it('releases everything when the window loses focus', () => {
    const im = new InputManager();
    key('keydown', 'KeyW');
    window.dispatchEvent(new Event('blur'));
    expect(im.read().throttle).toBe(0);
    im.dispose();
  });
});
