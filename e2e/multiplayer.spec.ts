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
