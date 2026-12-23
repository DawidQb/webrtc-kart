import { defineConfig, devices } from '@playwright/test';

/**
 * Two servers: the plain game build (dist/) and the encrypted site (dist-encrypted/).
 * `npm run e2e` builds both, using a throwaway test password.
 */
export const E2E_PASSWORD = 'e2e-test-password';
const GAME_PORT = 4173;
const SITE_PORT = 4174;

/** Fewer pixels than the default 1280×720: WebGL is rendered in software here. */
const viewport = { width: 960, height: 540 };

/** Chrome (Playwright's Chromium on CI) with software WebGL. */
const chrome = {
  viewport,
  ...(process.env.CI ? {} : { channel: 'chrome' }),
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
};

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  // On CI one test at a time: a race in software WebGL takes all the cores, and the online tests
  // beside it, two racing tabs each, then stalled for seconds on a slow machine.
  workers: process.env.CI ? 1 : undefined,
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
        viewport,
        ...(engine === 'firefox'
          ? { launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } } }
          : {}),
        // A trace of any failure, for the CI artifact.
        trace: 'retain-on-failure' as const,
      };
      /**
       * On CI's virtual display with software GL, Firefox now and then seems to stop drawing a
       * page after a race is torn down (its scripts still run, but a click never sees the
       * element settle); it has not reproduced on a real display. One retry there, with a
       * trace of the failure; Chrome keeps none, so real bugs there still fail the build.
       */
      const retries = process.env.CI ? 1 : 0;
      return [
        {
          name: engine,
          retries,
          // Playwright's WebKit can't connect WebRTC between two of its own pages (even a bare
          // RTCPeerConnection pair fails there), so the two-tab specs run in Firefox only.
          // WebKit <-> Chrome over real signaling was checked by hand.
          testIgnore: engine === 'webkit' ? /site\.spec|multiplayer/ : /site\.spec/,
          use: { ...device, baseURL: `http://localhost:${GAME_PORT}/webrtc-kart/` },
        },
        {
          name: `${engine}-site`,
          retries,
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
