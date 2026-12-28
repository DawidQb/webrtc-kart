import { getSettings } from '../settings';

/** What the thumbs are doing, as the input mapping sees it. */
export interface TouchState {
  /** -1..1, + = left (like KartInput). */
  steer: number;
  drift: boolean;
  brake: boolean;
  item: boolean;
}

export type TouchButton = 'drift' | 'brake' | 'item';

/** A thumb resting this close to where it came down (share of full lock) goes straight on. */
const REST = 0.08;
/** Over 1: finer steering near the middle, full lock still at the end. */
const CURVE = 1.3;
/** The physics starts a drift only when steering more than this. */
const DRIFT_STEER = 0.2;

/** Finger offset (share of full lock, + = right) to steering (+ = left). */
export function steerCurve(offset: number): number {
  const a = Math.min(1, Math.abs(offset));
  if (a <= REST) return 0;
  return -Math.sign(offset) * ((a - REST) / (1 - REST)) ** CURVE;
}

/**
 * The middle of the steering slider follows a finger that has gone past its end, so that turning
 * the other way works at once.
 */
export function followAnchor(anchor: number, x: number, reach: number): number {
  return Math.max(x - reach, Math.min(x + reach, anchor));
}

/** State of the on-screen controls (drawn and fed by ui/touch-controls). */
export class TouchInput {
  private readonly held = new Set<TouchButton>();
  /** Pressed since the last read: a tap shorter than a frame still counts once. */
  private readonly tapped = new Set<TouchButton>();
  private offset = 0;
  private drifting = false;

  /** Finger offset from the middle of the slider, as a share of full lock (+ = right). */
  steer(offset: number): void {
    this.offset = offset;
  }

  press(b: TouchButton): void {
    this.held.add(b);
    this.tapped.add(b);
  }

  release(b: TouchButton): void {
    this.held.delete(b);
  }

  /** Let go of everything (the page was hidden, the controls went away). */
  clear(): void {
    this.held.clear();
    this.tapped.clear();
    this.offset = 0;
    this.drifting = false;
  }

  read(): TouchState {
    const on = (b: TouchButton) => this.held.has(b) || this.tapped.has(b);
    const steer = steerCurve(this.offset);
    // Two thumbs never land together: a drift pressed a moment before the turn waits for it
    // (the physics looks at the steering only when the button goes down).
    this.drifting = on('drift') && (this.drifting || Math.abs(steer) > DRIFT_STEER);
    const state = { steer, drift: this.drifting, brake: on('brake'), item: on('item') };
    this.tapped.clear();
    return state;
  }
}

/**
 * Is this a phone or a tablet, played with the fingers? (A laptop with a touch screen has a mouse
 * as its main pointer.) `force` is the `?touch=` parameter: '1' or '0'.
 */
export function isTouchDevice(force: string | null = null): boolean {
  if (force === '1' || force === '0') return force === '1';
  return globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches ?? false;
}

/** With no more memory than this (GB) a computer gets the tracks' lighter form, too. */
const LITTLE_MEMORY = 4;

/**
 * Do the big tracks come in their lighter form? On a phone or a tablet, whose browser closes a page
 * that takes too much memory; where the light graphics are chosen; and, if nothing is, on a
 * computer with little memory (as far as the browser tells).
 */
export function isLight(): boolean {
  const search = new URLSearchParams(globalThis.location?.search);
  if (isTouchDevice(search.get('touch'))) return true;
  const { graphics } = getSettings();
  const memory = (globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory;
  return graphics === 'light' || (graphics === 'auto' && (memory ?? Infinity) <= LITTLE_MEMORY);
}
