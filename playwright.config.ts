import { defineConfig } from '@playwright/test';

/**
 * Two servers: the plain game build (dist/) and the encrypted site (dist-encrypted/).
 * `npm run e2e` builds both, using a throwaway test password.
 */
export const E2E_PASSWORD = 'e2e-test-password';
const GAME_PORT = 4173;
const SITE_PORT = 4174;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: {
    channel: process.env.CI ? undefined : 'chrome',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [
    {
      name: 'game',
      testIgnore: /site\.spec/,
      use: { baseURL: `http://localhost:${GAME_PORT}/webrtc-kart/` },
    },
    {
      name: 'site',
      testMatch: /site\.spec/,
      use: { baseURL: `http://localhost:${SITE_PORT}/webrtc-kart/` },
    },
  ],
  webServer: [
    { command: `node scripts/serve.ts dist ${GAME_PORT}`, port: GAME_PORT },
    {
      command: `node scripts/serve.ts dist-encrypted ${SITE_PORT}`,
      port: SITE_PORT,
    },
  ],
});
