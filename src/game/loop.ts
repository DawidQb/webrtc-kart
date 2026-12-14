/**
 * Fixed-timestep game loop: simulation runs at a constant rate (default 60 Hz),
 * rendering runs once per animation frame with an interpolation factor.
 */
export const SIM_DT = 1 / 60;
/** Longest frame simulated in full (longer gaps are dropped, e.g. a hidden tab). */
export const MAX_FRAME = 0.25;

export class FixedStepper {
  private acc = 0;
  constructor(
    private readonly step: (dt: number) => void,
    readonly dt = SIM_DT,
  ) {}

  /** Advance by real elapsed seconds; returns interpolation alpha in [0, 1). */
  advance(elapsed: number): number {
    this.acc += Math.min(Math.max(elapsed, 0), MAX_FRAME);
    while (this.acc >= this.dt) {
      this.step(this.dt);
      this.acc -= this.dt;
    }
    return this.acc / this.dt;
  }

  reset(): void {
    this.acc = 0;
  }
}

export function startLoop(
  update: (elapsed: number) => void,
  raf: (cb: (t: number) => void) => number = requestAnimationFrame,
): () => void {
  let last = -1;
  let running = true;
  const frame = (t: number) => {
    if (!running) return;
    const elapsed = last < 0 ? 0 : (t - last) / 1000;
    last = t;
    update(elapsed);
    raf(frame);
  };
  raf(frame);
  return () => {
    running = false;
  };
}
