import { defineConfig, devices } from '@playwright/test';

/**
 * Two servers: the plain game build (dist/) and the encrypted site (dist-encrypted/).
 * `npm run e2e` builds both, using a throwaway test password.
 */
export const E2E_PASSWORD = 'e2e-test-password';
const GAME_PORT = 4173;
const SITE_PORT = 4174;

/** Chrome (Playwright's Chromium on CI) with software WebGL. */
const chrome = {
  ...(process.env.CI ? {} : { channel: 'chrome' }),
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
};

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  projects: [
    {
      name: 'game',
      testIgnore: /site\.spec/,
      use: { ...chrome, baseURL: `http://localhost:${GAME_PORT}/webrtc-kart/` },
    },
    {
      name: 'site',
      testMatch: /site\.spec/,
      use: { ...chrome, baseURL: `http://localhost:${SITE_PORT}/webrtc-kart/` },
    },
    // Other engines (`npm run e2e:browsers`, a separate CI job).
    ...(['firefox', 'webkit'] as const).flatMap((engine) => {
      const device = {
        ...devices[engine === 'firefox' ? 'Desktop Firefox' : 'Desktop Safari'],
        // On CI these run headed on a virtual display (xvfb-run): headless Firefox on Linux
        // has no WebGL without a GPU.
        headless: !process.env.HEADED,
        // Fewer pixels: these engines render WebGL in software on CI.
        viewport: { width: 960, height: 540 },
        ...(engine === 'firefox'
          ? { launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } } }
          : {}),
      };
      return [
        {
          name: engine,
          // Playwright's WebKit can't connect WebRTC between two of its own pages (even a bare
          // RTCPeerConnection pair fails there), so the two-tab specs run in Firefox only.
          // WebKit <-> Chrome over real signaling was checked by hand.
          testIgnore: engine === 'webkit' ? /site\.spec|multiplayer/ : /site\.spec/,
          use: { ...device, baseURL: `http://localhost:${GAME_PORT}/webrtc-kart/` },
        },
        {
          name: `${engine}-site`,
          testMatch: /site\.spec/,
          use: { ...device, baseURL: `http://localhost:${SITE_PORT}/webrtc-kart/` },
        },
      ];
    }),
  ],
  webServer: [
    { command: `node scripts/serve.ts dist ${GAME_PORT}`, port: GAME_PORT },
    {
      command: `node scripts/serve.ts dist-encrypted ${SITE_PORT}`,
      port: SITE_PORT,
    },
  ],
});
