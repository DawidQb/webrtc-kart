import { describe, expect, it } from 'vitest';
import { readConfig } from '../src/config';

describe('readConfig', () => {
  it('strips the REST path from the Supabase URL', () => {
    const c = readConfig({
      VITE_SUPABASE_URL: 'https://x.supabase.co/rest/v1/',
      VITE_SUPABASE_ANON_KEY: 'k',
    });
    expect(c.supabaseUrl).toBe('https://x.supabase.co');
    expect(c.supabaseKey).toBe('k');
  });

  it('uses STUN only by default and adds TURN when configured', () => {
    expect(readConfig({}).iceServers).toHaveLength(1);
    const c = readConfig({
      VITE_TURN_URL: 'turn:t:3478',
      VITE_TURN_USERNAME: 'u',
      VITE_TURN_CREDENTIAL: 'p',
    });
    expect(c.iceServers[1]).toEqual({ urls: 'turn:t:3478', username: 'u', credential: 'p' });
  });
});
