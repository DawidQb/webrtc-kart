import {
  makeRoomCode,
  type SignalMessage,
  type SignalingTransport,
  type TransportFactory,
} from './signaling';

export type ConnStatus = 'starting' | 'waiting' | 'connecting' | 'connected' | 'closed';
/** not-found: no host answered; full: the room already has a guest; failed: WebRTC failed. */
export type ConnError = 'not-found' | 'full' | 'failed' | 'signaling';

export interface ConnectionOptions {
  transport: TransportFactory;
  iceServers: RTCIceServer[];
  createPeer?: (cfg: RTCConfiguration) => RTCPeerConnection;
  random?: () => number;
  /** Guest: give up if no host answers within this time (ms). */
  joinTimeout?: number;
  /** Give up if the peer connection isn't up within this time after the offer (ms). */
  connectTimeout?: number;
}

const PROBE_WAIT = 600;
const JOIN_RETRY = 1000;

/** Peer id: unpredictable, so nobody can impersonate a peer in a public room. */
function randomId(): string {
  const b = new Uint8Array(9);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(36).padStart(2, '0')).join('');
}

/**
 * One peer-to-peer link between the host and the guest. Signaling only runs until both
 * DataChannels are open; then the signaling transport is closed (no more Supabase traffic).
 *  - `state`: unordered, unreliable (maxRetransmits 0): frequent kart states.
 *  - `events`: reliable, ordered: everything else (JSON).
 */
export class Connection {
  status: ConnStatus = 'starting';
  error: ConnError | null = null;
  code = '';
  readonly id: string;
  private transport: SignalingTransport | null = null;
  private pc: RTCPeerConnection | null = null;
  private stateCh: RTCDataChannel | null = null;
  private eventsCh: RTCDataChannel | null = null;
  private peerId: string | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private earlyIce: Extract<SignalMessage, { type: 'ice' }>[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];
  private readonly statusCbs: ((c: Connection) => void)[] = [];
  private readonly eventCbs: ((msg: unknown) => void)[] = [];
  private readonly stateCbs: ((data: string | ArrayBuffer) => void)[] = [];

  private constructor(
    readonly role: 'host' | 'guest',
    private readonly opts: ConnectionOptions,
  ) {
    this.id = randomId();
  }

  /** Create a room and wait for a guest. */
  static host(opts: ConnectionOptions): Connection {
    const c = new Connection('host', opts);
    void c.startHost();
    return c;
  }

  /** Join a room by code. */
  static join(code: string, opts: ConnectionOptions): Connection {
    const c = new Connection('guest', opts);
    c.code = code;
    void c.startGuest();
    return c;
  }

  onStatus(cb: (c: Connection) => void): () => void {
    this.statusCbs.push(cb);
    return () => this.statusCbs.splice(this.statusCbs.indexOf(cb), 1);
  }

  onEvent(cb: (msg: unknown) => void): void {
    this.eventCbs.push(cb);
  }

  onState(cb: (data: string | ArrayBuffer) => void): void {
    this.stateCbs.push(cb);
  }

  sendEvent(msg: unknown): boolean {
    if (this.eventsCh?.readyState !== 'open') return false;
    this.eventsCh.send(JSON.stringify(msg));
    return true;
  }

  sendState(data: string | ArrayBuffer): boolean {
    if (this.stateCh?.readyState !== 'open') return false;
    this.stateCh.send(data as string);
    return true;
  }

  /** Is signaling still active? (false once connected or closed) */
  get signaling(): boolean {
    return this.transport !== null;
  }

  /**
   * The peer's network stack stopped answering (it may still come back). The browser answers for
   * a page that is merely busy, so this tells a closed or crashed page from a frozen one.
   */
  get unreachable(): boolean {
    return this.status === 'connected' && this.pc?.connectionState === 'disconnected';
  }

  close(): void {
    this.setStatus('closed');
  }

  // --- internals ---

  private setStatus(s: ConnStatus, error: ConnError | null = null): void {
    if (this.status === 'closed') return;
    if (error) this.error = error;
    this.status = s;
    if (s === 'connected' || s === 'closed') this.stopSignaling();
    if (s === 'closed') {
      this.stateCh?.close();
      this.eventsCh?.close();
      this.pc?.close();
    }
    for (const cb of [...this.statusCbs]) cb(this);
  }

  private fail(error: ConnError): void {
    this.setStatus('closed', error);
  }

  private stopSignaling(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.transport?.close();
    this.transport = null;
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private send(msg: SignalMessage): void {
    this.transport?.send(msg);
  }

  private async open(code: string): Promise<boolean> {
    this.transport?.close();
    this.transport = this.opts.transport(code);
    this.transport.onMessage((m) => this.onSignal(m));
    try {
      await this.transport.ready;
      return this.status !== 'closed';
    } catch {
      this.fail('signaling');
      return false;
    }
  }

  private async startHost(): Promise<void> {
    const rnd = this.opts.random ?? Math.random;
    // Pick a code nobody else is hosting right now.
    for (let attempt = 0; attempt < 4; attempt++) {
      this.code = makeRoomCode(rnd);
      this.taken = false;
      if (!(await this.open(this.code))) return;
      this.send({ v: 1, type: 'probe', from: this.id });
      await new Promise<void>((r) => this.later(PROBE_WAIT, r));
      if (this.status === 'closed') return;
      if (!this.taken) {
        this.setStatus('waiting');
        return;
      }
    }
    this.fail('signaling');
  }
  private taken = false;

  private async startGuest(): Promise<void> {
    if (!(await this.open(this.code))) return;
    this.setStatus('waiting');
    const join = () => {
      if (this.peerId || this.status === 'closed') return;
      this.send({ v: 1, type: 'join', from: this.id });
      this.later(JOIN_RETRY, join);
    };
    join();
    this.later(this.opts.joinTimeout ?? 8000, () => {
      if (!this.peerId) this.fail('not-found');
    });
  }

  private onSignal(m: SignalMessage): void {
    if (m.from === this.id) return;
    if ('to' in m && m.to !== this.id) return;
    switch (m.type) {
      case 'probe':
        if (this.role === 'host' && this.status !== 'starting')
          this.send({ v: 1, type: 'host-here', from: this.id, to: m.from });
        break;
      case 'host-here':
        this.taken = true;
        break;
      case 'join':
        if (this.role !== 'host' || this.status === 'starting') break;
        if (this.peerId && this.peerId !== m.from) {
          this.send({ v: 1, type: 'full', from: this.id, to: m.from });
        } else if (!this.peerId) {
          this.peerId = m.from;
          void this.makeOffer();
        }
        break;
      case 'full':
        if (this.role === 'guest' && !this.peerId) this.fail('full');
        break;
      case 'offer':
        if (this.role === 'guest' && !this.peerId) {
          this.peerId = m.from;
          this.pendingIce.push(
            ...this.earlyIce.filter((e) => e.from === m.from).map((e) => e.candidate),
          );
          this.earlyIce = [];
          void this.acceptOffer(m.sdp);
        }
        break;
      case 'answer':
        if (this.role === 'host' && m.from === this.peerId && this.pc) {
          void this.pc
            .setRemoteDescription({ type: 'answer', sdp: m.sdp })
            .then(() => this.flushIce())
            .catch(() => this.fail('failed'));
        }
        break;
      case 'ice':
        if (!this.peerId) {
          // A candidate can overtake the offer: keep it until we know who the host is.
          if (this.earlyIce.length < 50) this.earlyIce.push(m);
          break;
        }
        if (m.from !== this.peerId) break;
        if (this.pc?.remoteDescription) void this.pc.addIceCandidate(m.candidate).catch(() => {});
        else this.pendingIce.push(m.candidate);
        break;
    }
  }

  private flushIce(): void {
    for (const c of this.pendingIce) void this.pc?.addIceCandidate(c).catch(() => {});
    this.pendingIce = [];
  }

  private createPeer(): RTCPeerConnection {
    const make = this.opts.createPeer ?? ((cfg) => new RTCPeerConnection(cfg));
    const pc = make({ iceServers: this.opts.iceServers });
    this.pc = pc;
    pc.onicecandidate = (e) => {
      if (e.candidate && this.peerId) {
        this.send({
          v: 1,
          type: 'ice',
          from: this.id,
          to: this.peerId,
          candidate: e.candidate.toJSON(),
        });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        if (this.status === 'connected') this.close();
        else this.fail('failed');
      }
    };
    this.setStatus('connecting');
    this.later(this.opts.connectTimeout ?? 20000, () => {
      if (this.status !== 'connected') this.fail('failed');
    });
    return pc;
  }

  private attach(ch: RTCDataChannel): void {
    if (ch.label === 'state') this.stateCh = ch;
    else if (ch.label === 'events') this.eventsCh = ch;
    else return;
    ch.binaryType = 'arraybuffer';
    ch.onopen = () => this.checkOpen();
    ch.onclose = () => {
      if (this.status === 'connected') this.close();
    };
    ch.onmessage = (e: MessageEvent) => {
      if (ch.label === 'state') for (const cb of this.stateCbs) cb(e.data);
      else {
        let msg: unknown;
        try {
          msg = JSON.parse(e.data as string);
        } catch {
          return;
        }
        for (const cb of this.eventCbs) cb(msg);
      }
    };
    this.checkOpen();
  }

  private checkOpen(): void {
    if (
      this.status === 'connecting' &&
      this.stateCh?.readyState === 'open' &&
      this.eventsCh?.readyState === 'open'
    ) {
      this.setStatus('connected');
    }
  }

  private async makeOffer(): Promise<void> {
    const pc = this.createPeer();
    this.attach(pc.createDataChannel('state', { ordered: false, maxRetransmits: 0 }));
    this.attach(pc.createDataChannel('events', { ordered: true }));
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.send({ v: 1, type: 'offer', from: this.id, to: this.peerId!, sdp: offer.sdp! });
    } catch {
      this.fail('failed');
    }
  }

  private async acceptOffer(sdp: string): Promise<void> {
    const pc = this.createPeer();
    pc.ondatachannel = (e) => this.attach(e.channel);
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp });
      this.flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.send({ v: 1, type: 'answer', from: this.id, to: this.peerId!, sdp: answer.sdp! });
    } catch {
      this.fail('failed');
    }
  }
}
