import { expect, test } from '@playwright/test';

// Two tabs in one browser: same-browser signaling, real WebRTC DataChannels.
test('two tabs connect over WebRTC and exchange a test message', async ({ context }) => {
  const host = await context.newPage();
  const guest = await context.newPage();
  const errors: string[] = [];
  for (const p of [host, guest]) p.on('pageerror', (e) => errors.push(e.message));
  await host.goto('./?signal=local');
  await host.getByRole('button', { name: 'Gra wieloosobowa' }).click();
  await host.getByRole('button', { name: 'Utwórz wyścig' }).click();
  const code = (await host.locator('.mp-code').textContent())!;
  expect(code).toMatch(/^[A-Z2-9]{4}$/);

  // The guest opens the shared link.
  await guest.goto(`./?signal=local#room=${code}`);
  await expect(guest.locator('.mp-status.connected')).toBeVisible({ timeout: 20_000 });
  await expect(host.locator('.mp-status.connected')).toBeVisible();
  await expect(guest.locator('.mp-ping')).toHaveText(/Ping: \d+ ms/);
  await expect(host.locator('.mp-ping')).toHaveText(/Ping: \d+ ms/);
  // The link's hash is cleaned up so a reload doesn't re-join.
  expect(new URL(guest.url()).hash).toBe('');

  await guest.getByRole('button', { name: 'Rozłącz' }).click();
  await expect(host.locator('.mp-status.error')).toHaveText('Połączenie zostało przerwane.');
  expect(errors).toEqual([]);
});
