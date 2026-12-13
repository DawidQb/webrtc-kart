/** Build-time configuration, injected by Vite from env vars (see .env.example). */
export interface AppConfig {
  supabaseUrl: string;
  supabaseKey: string;
  iceServers: RTCIceServer[];
}

export function readConfig(env: Record<string, string | undefined> = import.meta.env): AppConfig {
  const iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
  if (env.VITE_TURN_URL) {
    iceServers.push({
      urls: env.VITE_TURN_URL,
      username: env.VITE_TURN_USERNAME || undefined,
      credential: env.VITE_TURN_CREDENTIAL || undefined,
    });
  }
  return {
    supabaseUrl: (env.VITE_SUPABASE_URL ?? '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, ''),
    supabaseKey: env.VITE_SUPABASE_ANON_KEY ?? '',
    iceServers,
  };
}
