import type { KartInput } from './kart-physics';
import type { TouchInput, TouchState } from './touch';

/** Raw device state, mapped to a KartInput. Pure, so the mapping can be unit tested. */
export interface DeviceState {
  keys: ReadonlySet<string>;
  /** Standard-mapping gamepad snapshot, or null. */
  pad: { axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] } | null;
  /** On-screen controls, or null (no touch screen, or a gamepad is used instead). */
  touch?: TouchState | null;
}

const DEADZONE = 0.15;

const has = (keys: ReadonlySet<string>, ...codes: string[]) => codes.some((c) => keys.has(c));

export function mapInput(dev: DeviceState): KartInput & { pause: boolean } {
  const k = dev.keys;
  let throttle = has(k, 'KeyW', 'ArrowUp') ? 1 : 0;
  let brake = has(k, 'KeyS', 'ArrowDown') ? 1 : 0;
  let steer = (has(k, 'KeyA', 'ArrowLeft') ? 1 : 0) - (has(k, 'KeyD', 'ArrowRight') ? 1 : 0);
  let drift = has(k, 'Space');
  let item = has(k, 'ShiftLeft', 'ShiftRight', 'KeyE');
  let pause = has(k, 'Escape');

  const p = dev.pad;
  if (p) {
    const b = (i: number) => p.buttons[i] ?? { pressed: false, value: 0 };
    throttle = Math.max(throttle, b(0).pressed ? 1 : 0, b(7).value);
    brake = Math.max(brake, b(1).pressed ? 1 : 0, b(6).value);
    const ax = p.axes[0] ?? 0;
    const stick = Math.abs(ax) > DEADZONE ? -(ax - Math.sign(ax) * DEADZONE) / (1 - DEADZONE) : 0;
    const dpad = (b(14).pressed ? 1 : 0) - (b(15).pressed ? 1 : 0);
    if (stick !== 0) steer = stick;
    else if (dpad !== 0) steer = dpad;
    drift = drift || b(5).pressed;
    item = item || b(2).pressed || b(4).pressed;
    pause = pause || b(9).pressed;
  }

  const t = dev.touch;
  if (t) {
    if (t.steer !== 0) steer = t.steer;
    if (t.brake) brake = 1;
    drift = drift || t.drift;
    item = item || t.item;
    // Two thumbs are busy enough: the kart accelerates by itself unless it is braking.
    throttle = brake > 0 ? 0 : 1;
  }
  return {
    throttle: clamp01(throttle),
    brake: clamp01(brake),
    steer: Math.max(-1, Math.min(1, steer)),
    drift,
    item,
    pause,
  };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Tracks keyboard state and polls the first connected gamepad. */
export class InputManager {
  private readonly keys = new Set<string>();
  /** Keys pressed since the last read: a tap shorter than a frame still counts once. */
  private readonly tapped = new Set<string>();
  private readonly off: () => void;
  /** A gamepad is connected (as of the last read): it replaces the on-screen controls. */
  padConnected = false;

  constructor(
    target: Window = window,
    private readonly touch: TouchInput | null = null,
  ) {
    const down = (e: KeyboardEvent) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      this.keys.add(e.code);
      this.tapped.add(e.code);
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.code);
    const blur = () => {
      this.keys.clear();
      this.tapped.clear();
    };
    target.addEventListener('keydown', down);
    target.addEventListener('keyup', up);
    target.addEventListener('blur', blur);
    this.off = () => {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', blur);
    };
  }

  read(): KartInput & { pause: boolean } {
    let pad: DeviceState['pad'] = null;
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads?.();
    if (pads)
      for (const g of pads)
        if (g && g.connected) {
          pad = g;
          break;
        }
    const keys = this.tapped.size ? new Set([...this.keys, ...this.tapped]) : this.keys;
    this.tapped.clear();
    this.padConnected = !!pad;
    return mapInput({ keys, pad, touch: pad ? null : this.touch?.read() });
  }

  dispose(): void {
    this.off();
  }
}

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
