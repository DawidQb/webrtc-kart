/** Minimal fake of the WebAudio API: enough for the engine, SFX and voices; records activity. */
export class FakeParam {
  value: number;
  events: { kind: string; value: number; time: number }[] = [];
  constructor(v = 0) {
    this.value = v;
  }
  private rec(kind: string, value: number, time: number) {
    this.events.push({ kind, value, time });
    this.value = value;
    return this;
  }
  setValueAtTime(v: number, t: number) {
    return this.rec('set', v, t);
  }
  linearRampToValueAtTime(v: number, t: number) {
    return this.rec('linear', v, t);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    if (v <= 0) throw new RangeError('exponential ramp to <= 0');
    return this.rec('exp', v, t);
  }
  setTargetAtTime(v: number, t: number) {
    return this.rec('target', v, t);
  }
  cancelScheduledValues() {
    return this;
  }
}

class FakeNode {
  connections: FakeNode[] = [];
  constructor(readonly ctx: FakeAudioContext) {}
  connect<T extends FakeNode>(n: T): T {
    this.connections.push(n);
    return n;
  }
  disconnect() {
    this.connections = [];
  }
}

class FakeScheduled extends FakeNode {
  started: number | null = null;
  stopped: number | null = null;
  start(t = 0) {
    if (this.started !== null) throw new Error('started twice');
    this.started = t;
    this.ctx.started.push(this);
  }
  stop(t = 0) {
    this.stopped = t;
  }
}

export class FakeOscillator extends FakeScheduled {
  type = 'sine';
  frequency = new FakeParam(440);
  detune = new FakeParam(0);
}

export class FakeBufferSource extends FakeScheduled {
  buffer: unknown = null;
  loop = false;
  playbackRate = new FakeParam(1);
}

export class FakeGain extends FakeNode {
  gain = new FakeParam(1);
}

export class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam(350);
  Q = new FakeParam(1);
}

export class FakeAudioContext {
  currentTime = 0;
  sampleRate = 8000;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  destination = new FakeNode(this);
  started: FakeScheduled[] = [];
  gains: FakeGain[] = [];
  createGain() {
    const g = new FakeGain(this);
    this.gains.push(g);
    return g;
  }
  createOscillator() {
    return new FakeOscillator(this);
  }
  createBiquadFilter() {
    return new FakeFilter(this);
  }
  createBufferSource() {
    return new FakeBufferSource(this);
  }
  createBuffer(_ch: number, len: number) {
    const data = new Float32Array(len);
    return { length: len, getChannelData: () => data };
  }
  async resume() {
    this.state = 'running';
  }
  async close() {
    this.state = 'closed';
  }
}

export const fakeFactory = () => {
  const ctx = new FakeAudioContext();
  return { ctx, factory: () => ctx as unknown as AudioContext };
};
