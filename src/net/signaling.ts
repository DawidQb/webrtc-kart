import type { AppConfig } from '../config';

/** Signaling protocol version: peers ignore messages from other versions. */
export const SIGNAL_VERSION = 1;

export type SignalMessage =
  | { v: 1; type: 'probe'; from: string }
  | { v: 1; type: 'host-here'; from: string; to: string }
  | { v: 1; type: 'join'; from: string }
  | { v: 1; type: 'full'; from: string; to: string }
  | { v: 1; type: 'offer'; from: string; to: string; sdp: string }
  | { v: 1; type: 'answer'; from: string; to: string; sdp: string }
  | { v: 1; type: 'ice'; from: string; to: string; candidate: RTCIceCandidateInit };

const TYPES = new Set(['probe', 'host-here', 'join', 'full', 'offer', 'answer', 'ice']);
const str = (v: unknown, max = 100_000) => typeof v === 'string' && v.length > 0 && v.length <= max;

/** Validate an untrusted message from the channel (anyone can broadcast on a public room). */
export function parseSignal(raw: unknown): SignalMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (m.v !== SIGNAL_VERSION || !TYPES.has(m.type as string) || !str(m.from, 40)) return null;
  const needsTo = m.type !== 'probe' && m.type !== 'join';
  if (needsTo && !str(m.to, 40)) return null;
  if ((m.type === 'offer' || m.type === 'answer') && !str(m.sdp)) return null;
  if (m.type === 'ice') {
    const c = m.candidate as Record<string, unknown> | null;
    if (!c || typeof c !== 'object' || typeof c.candidate !== 'string') return null;
  }
  return m as unknown as SignalMessage;
}

/** A room's message bus. Used only until the peers are connected. */
export interface SignalingTransport {
  /** Resolves once subscribed (messages sent before may be lost). */
  ready: Promise<void>;
  send(msg: SignalMessage): void;
  onMessage(cb: (msg: SignalMessage) => void): void;
  /** Unsubscribe and drop the connection to the signaling service. */
  close(): void;
}

export type TransportFactory = (code: string) => SignalingTransport;

// Room codes: 4 characters without look-alikes (0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;

export function makeRoomCode(rnd: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += ALPHABET[Math.floor(rnd() * ALPHABET.length)];
  return s;
}

/** Normalise a typed or pasted code ("kx7p", " KX-7P ") to "KX7P", or null if invalid. */
export function parseRoomCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s-]/g, '');
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!ALPHABET.includes(ch)) return null;
  return s;
}

/** Room code from a `#room=CODE` link. */
export function roomFromHash(hash: string): string | null {
  const m = /(?:^#|&)room=([^&]+)/.exec(hash);
  return m ? parseRoomCode(decodeURIComponent(m[1])) : null;
}

export function roomLink(code: string, loc: { origin: string; pathname: string }): string {
  return `${loc.origin}${loc.pathname}#room=${code}`;
}

/** Same-browser transport (two tabs on one machine): dev mode and e2e tests. */
export const localTransport: TransportFactory = (code) => {
  const bc = new BroadcastChannel(`webrtc-kart:room:${code}`);
  const subs: ((m: SignalMessage) => void)[] = [];
  bc.onmessage = (e) => {
    const m = parseSignal(e.data);
    if (m) for (const cb of subs) cb(m);
  };
  return {
    ready: Promise.resolve(),
    send: (m) => bc.postMessage(m),
    onMessage: (cb) => subs.push(cb),
    close: () => bc.close(),
  };
};

/** Supabase Realtime Broadcast on the public channel `room:<CODE>`: no tables, auth or functions. */
export function supabaseTransport(config: AppConfig): TransportFactory {
  return (code) => {
    const subs: ((m: SignalMessage) => void)[] = [];
    let closed = false;
    let channel: { send(m: unknown): unknown; unsubscribe(): unknown } | null = null;
    let client: { removeAllChannels(): unknown; realtime: { disconnect(): void } } | null = null;
    const shutdown = () => {
      void channel?.unsubscribe();
      void client?.removeAllChannels();
      client?.realtime.disconnect();
      channel = null;
      client = null;
    };
    const ready = (async () => {
      const { createClient } = await import('@supabase/supabase-js');
      const sb = createClient(config.supabaseUrl, config.supabaseKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      client = sb as unknown as typeof client;
      const ch = sb.channel(`room:${code}`, { config: { broadcast: { self: false, ack: false } } });
      ch.on('broadcast', { event: 'signal' }, ({ payload }) => {
        const m = parseSignal(payload);
        if (m && !closed) for (const cb of subs) cb(m);
      });
      await new Promise<void>((resolve, reject) => {
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') resolve();
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error(status));
        });
      });
      channel = {
        send: (m) => ch.send({ type: 'broadcast', event: 'signal', payload: m }),
        unsubscribe: () => ch.unsubscribe(),
      };
      if (closed) shutdown();
    })();
    return {
      ready,
      send: (m) => void channel?.send(m),
      onMessage: (cb) => subs.push(cb),
      close: () => {
        closed = true;
        shutdown();
      },
    };
  };
}

/** Pick the transport: Supabase when configured (and not forced local), else same-browser. */
export function pickTransport(
  config: AppConfig,
  forceLocal: boolean,
): {
  factory: TransportFactory;
  local: boolean;
} {
  if (!forceLocal && config.supabaseUrl && config.supabaseKey) {
    return { factory: supabaseTransport(config), local: false };
  }
  return { factory: localTransport, local: true };
}
