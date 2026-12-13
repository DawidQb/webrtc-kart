import { expect, test, type Page } from '@playwright/test';

// Two tabs in one browser: same-browser signaling, real WebRTC DataChannels.
// Tabs on CI are slow (the connection itself takes ~1–2 s): skip the 3D menu backdrop and allow
// plenty of time.
async function connect(context: import('@playwright/test').BrowserContext) {
  const host = await context.newPage();
  const guest = await context.newPage();
  const errors: string[] = [];
  for (const p of [host, guest]) p.on('pageerror', (e) => errors.push(e.message));
  await host.goto('./?signal=local&nobackdrop=1');
  await host.getByRole('button', { name: 'Gra wieloosobowa' }).click();
  await host.getByRole('button', { name: 'Utwórz wyścig' }).click();
  const code = (await host.locator('.mp-code').textContent())!;
  expect(code).toMatch(/^[A-Z2-9]{4}$/);
  // The guest opens the shared link.
  await guest.goto(`./?signal=local&nobackdrop=1#room=${code}`, { timeout: 60_000 });
  await expect(guest.locator('.lobby')).toBeVisible({ timeout: 60_000 });
  await expect(host.locator('.lobby')).toBeVisible();
  return { host, guest, errors };
}

const activeTrack = (p: Page) => p.locator('.lobby .track-card.active');

test('two tabs connect over WebRTC and exchange a test message', async ({ context }) => {
  test.setTimeout(150_000);
  const { host, guest, errors } = await connect(context);
  await expect(guest.locator('.mp-ping')).toHaveText(/Ping: \d+ ms/);
  await expect(host.locator('.mp-ping')).toHaveText(/Ping: \d+ ms/);
  // The link's hash is cleaned up so a reload doesn't re-join.
  expect(new URL(guest.url()).hash).toBe('');

  await guest.getByRole('button', { name: 'Rozłącz' }).click();
  await expect(host.locator('.mp-status.error')).toHaveText('Połączenie zostało przerwane.');
  expect(errors).toEqual([]);
});

test('lobby: host picks settings, guest gets ready, both start the race', async ({ context }) => {
  test.setTimeout(150_000);
  const { host, guest, errors } = await connect(context);
  await expect(host.locator('.lobby-player')).toHaveCount(2);
  await expect(guest.locator('.lobby-player.me .name')).toContainText('(ty)');

  await host.getByRole('button', { name: 'Neonowe Miasto' }).click();
  await expect(activeTrack(guest)).toContainText('Neonowe Miasto');
  await expect(host.getByRole('button', { name: 'Start!' })).toBeDisabled();
  await guest.getByRole('button', { name: 'Jestem gotowy!' }).click();
  await expect(host.locator('.lobby-player .ready.yes')).toHaveText('Gotowy');
  await host.getByRole('button', { name: 'Start!' }).click();

  for (const p of [host, guest]) {
    await expect(p.locator('.hud')).toBeVisible({ timeout: 30_000 });
  }
  expect(errors).toEqual([]);
});

test('online race: both tabs race each other and see identical results', async ({ context }) => {
  test.setTimeout(240_000);
  const host = await context.newPage();
  const guest = await context.newPage();
  const errors: string[] = [];
  for (const p of [host, guest]) p.on('pageerror', (e) => errors.push(e.message));
  // ?laps=1 on the host shortens the race; ?autoplay=1 lets the autopilot drive both.
  await host.goto('./?signal=local&nobackdrop=1&laps=1&autoplay=1&debug=1');
  await host.getByRole('button', { name: 'Gra wieloosobowa' }).click();
  await host.getByRole('button', { name: 'Utwórz wyścig' }).click();
  const code = (await host.locator('.mp-code').textContent())!;
  await guest.goto(`./?signal=local&nobackdrop=1&autoplay=1&debug=1#room=${code}`, {
    timeout: 60_000,
  });
  await guest.getByRole('button', { name: 'Jestem gotowy!' }).click({ timeout: 60_000 });
  await host.getByRole('button', { name: 'Start!' }).click();

  // While racing, each tab shows the other's kart moving (state over the DataChannel).
  type W = {
    __session: () => { phase: string; racers: { kart: { x: number; z: number } }[] } | null;
  };
  const kartOf = (p: typeof host, slot: number) =>
    p.evaluate((i) => {
      const s = (window as unknown as W).__session();
      return s && s.phase !== 'countdown' ? s.racers[i].kart : null;
    }, slot);
  // Wait until both tabs are past the countdown (slow CI tabs may differ a little).
  await expect.poll(() => kartOf(guest, 0), { timeout: 30_000 }).not.toBeNull();
  await expect.poll(() => kartOf(host, 1), { timeout: 30_000 }).not.toBeNull();
  const a = (await kartOf(guest, 0))!;
  const a2 = (await kartOf(host, 1))!;
  await host.waitForTimeout(6000);
  const b = (await kartOf(guest, 0))!;
  const b2 = (await kartOf(host, 1))!;
  // (Slow CI renders few frames, so only require clear movement.)
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(5); // host's kart, seen by the guest
  expect(Math.hypot(a2.x - b2.x, a2.z - b2.z)).toBeGreaterThan(5); // and vice versa

  for (const p of [host, guest]) {
    await expect(p.locator('table.results')).toBeVisible({ timeout: 180_000 });
  }
  const rows = (p: typeof host) =>
    p
      .locator('table.results tbody tr')
      .evaluateAll((trs) =>
        trs.map((tr) => [...tr.querySelectorAll('td')].slice(1).map((td) => td.textContent)),
      );
  const hr = await rows(host);
  expect(hr).toHaveLength(4);
  expect(await rows(guest)).toEqual(hr);
  // Online there's no "Race again"; just back to the menu.
  await expect(guest.getByRole('button', { name: 'Jeszcze raz' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
