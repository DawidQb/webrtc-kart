import { parseSignal, type SignalMessage, type TransportFactory } from '../../src/net/signaling';

/** In-memory signaling bus: like a broadcast channel per room (not delivered to the sender). */
export function memoryBus() {
  const rooms = new Map<string, Set<(m: SignalMessage) => void>>();
  const sent: { code: string; msg: SignalMessage }[] = [];
  let open = 0;
  const factory: TransportFactory = (code) => {
    const subs: ((m: SignalMessage) => void)[] = [];
    const deliver = (m: SignalMessage) => {
      for (const cb of subs) cb(m);
    };
    let set = rooms.get(code);
    if (!set) rooms.set(code, (set = new Set()));
    set.add(deliver);
    open++;
    let closed = false;
    return {
      ready: Promise.resolve(),
      send: (m) => {
        if (closed) throw new Error('send after close');
        sent.push({ code, msg: m });
        // Round-trip through JSON + validation, like the real transports.
        const copy = parseSignal(JSON.parse(JSON.stringify(m)));
        for (const other of rooms.get(code) ?? []) {
          if (other !== deliver && copy) queueMicrotask(() => other(copy));
        }
      },
      onMessage: (cb) => subs.push(cb),
      close: () => {
        if (closed) return;
        closed = true;
        open--;
        rooms.get(code)?.delete(deliver);
      },
    };
  };
  /** Inject a raw (possibly malicious) message into a room. */
  const inject = (code: string, raw: unknown) => {
    const m = parseSignal(raw);
    if (m) for (const cb of rooms.get(code) ?? []) queueMicrotask(() => cb(m));
  };
  return { factory, sent, inject, openCount: () => open };
}

/** Optional network conditions for FakeChannel (null = instant, lossless). */
export interface NetConditions {
  /** One-way delay per message (ms); called per message, so it can jitter. */
  latency(): number;
  /** Fraction of `state` messages lost (the unreliable channel). */
  loss: number;
  rnd(): number;
}

export class FakeChannel {
  static conditions: NetConditions | null = null;
  private lastAt = 0;
  readyState: RTCDataChannelState = 'connecting';
  binaryType = 'blob';
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  remote: FakeChannel | null = null;
  constructor(
    readonly label: string,
    readonly init: RTCDataChannelInit = {},
  ) {}
  send(data: unknown) {
    if (this.readyState !== 'open') throw new Error('not open');
    const r = this.remote;
    const c = FakeChannel.conditions;
    if (!c) {
      queueMicrotask(() => r?.onmessage?.({ data }));
      return;
    }
    const reliable = this.init.maxRetransmits === undefined;
    if (!reliable && c.rnd() < c.loss) return;
    let at = Date.now() + c.latency();
    // The reliable channel is ordered; the state channel may reorder.
    if (reliable) at = Math.max(at, this.lastAt);
    this.lastAt = at;
    setTimeout(() => r?.onmessage?.({ data }), at - Date.now());
  }
  close() {
    if (this.readyState === 'closed') return;
    this.readyState = 'closed';
    this.onclose?.();
    const r = this.remote;
    this.remote = null;
    r?.close();
  }
  open() {
    this.readyState = 'open';
    this.onopen?.();
  }
}

const registry = new Map<string, FakePeer>();
let tokens = 0;

/** Fake RTCPeerConnection: links to its partner via the SDP token; channels open after `openDelay` ms. */
export class FakePeer {
  static openDelay = 50;
  static all: FakePeer[] = [];
  readonly token = `p${++tokens}`;
  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  connectionState: RTCPeerConnectionState = 'new';
  onicecandidate: ((e: { candidate: { toJSON(): RTCIceCandidateInit } | null }) => void) | null =
    null;
  ondatachannel: ((e: { channel: FakeChannel }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  channels: FakeChannel[] = [];
  ice: RTCIceCandidateInit[] = [];
  closed = false;
  constructor(readonly config: RTCConfiguration) {
    registry.set(this.token, this);
    FakePeer.all.push(this);
  }
  createDataChannel(label: string, init?: RTCDataChannelInit) {
    const c = new FakeChannel(label, init);
    this.channels.push(c);
    return c;
  }
  async createOffer() {
    return { type: 'offer' as const, sdp: `offer:${this.token}` };
  }
  async createAnswer() {
    return { type: 'answer' as const, sdp: `answer:${this.token}` };
  }
  async setLocalDescription(d: RTCSessionDescriptionInit) {
    this.localDescription = d;
    const cand = { candidate: `candidate:${this.token}`, sdpMid: '0' };
    queueMicrotask(() => this.onicecandidate?.({ candidate: { toJSON: () => cand } }));
  }
  async setRemoteDescription(d: RTCSessionDescriptionInit) {
    this.remoteDescription = d;
    if (d.type !== 'answer') return;
    const guest = registry.get(d.sdp!.split(':')[1])!;
    for (const c of this.channels) {
      const g = new FakeChannel(c.label, c.init);
      c.remote = g;
      g.remote = c;
      guest.channels.push(g);
      guest.ondatachannel?.({ channel: g });
    }
    setTimeout(() => {
      if (this.closed || guest.closed) return;
      this.connectionState = guest.connectionState = 'connected';
      for (const c of [...this.channels, ...guest.channels]) c.open();
    }, FakePeer.openDelay);
  }
  async addIceCandidate(c: RTCIceCandidateInit) {
    this.ice.push(c);
  }
  fail() {
    this.connectionState = 'failed';
    this.onconnectionstatechange?.();
  }
  close() {
    this.closed = true;
    for (const c of this.channels) c.close();
  }
}

export const createFakePeer = (cfg: RTCConfiguration) =>
  new FakePeer(cfg) as unknown as RTCPeerConnection;
