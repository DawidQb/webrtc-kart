/**
 * Release check against the deployed site (PRD §18), driving real browsers.
 *
 *   SITE_URL=https://<user>.github.io/webrtc-kart/ SITE_PASSWORD=... node scripts/verify-deployed.ts
 *
 * The password comes only from the environment and is never printed. Online checks pair Chrome
 * with Firefox over the real Supabase signaling of the deployed build (both on this machine).
 * Different networks can only be checked by two people.
 */
import { chromium, firefox, type Browser, type Page } from '@playwright/test';
import { TRACK_IDS } from '../src/tracks/types.ts';

const URL_ = process.env.SITE_URL;
const PASSWORD = process.env.SITE_PASSWORD;
if (!URL_ || !PASSWORD) {
  console.error('Set SITE_URL and SITE_PASSWORD.');
  process.exit(2);
}
const base = URL_.endsWith('/') ? URL_ : `${URL_}/`;

const results: { item: string; ok: boolean; note: string }[] = [];
async function check(item: string, fn: () => Promise<string | void>) {
  const t0 = Date.now();
  try {
    const note = (await fn()) ?? '';
    results.push({ item, ok: true, note: `${note} (${((Date.now() - t0) / 1000).toFixed(0)} s)` });
  } catch (e) {
    results.push({ item, ok: false, note: String(e).split('\n')[0] });
  }
  const r = results.at(-1)!;
  console.log(`${r.ok ? '✓' : '✗'} ${item} — ${r.note}`);
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

type Session = {
  phase: string;
  tt: { ghost: unknown } | null;
  racers: { setup: { name: string } }[];
};
type W = { __session: () => Session | null; __audio: { log: string[] } };

/** A fresh browser context, unlocked. Errors on the page are collected. */
async function unlocked(browser: Browser, query = '') {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  await page.fill('#password', PASSWORD!);
  await page.click('#submit');
  await page.locator('#app[data-ready="true"]').waitFor({ timeout: 60_000 });
  if (query) await open(page, query);
  return { ctx, page, errors };
}

async function open(page: Page, query: string) {
  await page.goto(`${base}?${query}`);
  await page.locator('#app[data-ready="true"]').waitFor({ timeout: 60_000 });
}

const chrome = await chromium.launch({
  channel: 'chrome',
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const fox = await firefox.launch({ firefoxUserPrefs: { 'media.autoplay.default': 0 } });

// 1. Only the unlock page; the game is not readable without the password.
await check('§18.1 only the unlock page is public; game assets are encrypted', async () => {
  const html = await (await fetch(base)).text();
  assert(html.includes('id="password"'), 'no password field');
  assert(!/three|RaceSession|kart-physics/i.test(html), 'game code in the HTML');
  const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => new URL(m[1], base).href);
  let payload = 0;
  for (const u of urls) {
    const body = Buffer.from(await (await fetch(u)).arrayBuffer());
    const text = body.toString('latin1');
    assert(!/WebGLRenderer|RaceSession|supabase\.co/.test(text), `readable game code in ${u}`);
    if (u.endsWith('.bin')) payload = body.length;
  }
  const m = html.match(/payload-[\w]+\.bin/) ?? (await findPayload(urls));
  assert(m || payload, 'no encrypted payload referenced');
  const page = await (await chrome.newContext()).newPage();
  await page.goto(base);
  await page.fill('#password', 'definitely-wrong');
  await page.click('#submit');
  await page.locator('#error').waitFor();
  assert((await page.locator('canvas').count()) === 0, 'game shown after a wrong password');
  await page.context().close();
  return 'wrong password rejected';
});

async function findPayload(urls: string[]) {
  for (const u of urls) {
    if (!u.endsWith('.js')) continue;
    const m = (await (await fetch(u)).text()).match(/payload-[\w]+\.bin/);
    if (m) return m;
  }
  return null;
}

// 2. Race vs AI: every track, power-ups on/off, all difficulties (simulated faster).
await check(
  `§18.2 race vs AI: ${TRACK_IDS.length} tracks × power-ups on/off × 3 difficulties`,
  async () => {
    const { ctx, page, errors } = await unlocked(chrome);
    const done: string[] = [];
    for (const track of TRACK_IDS)
      for (const powerUps of [true, false])
        for (const difficulty of ['easy', 'normal', 'hard']) {
          await page.evaluate(
            ([p, d]) => {
              const raw = localStorage.getItem('wk.settings');
              const s = raw ? JSON.parse(raw) : {};
              localStorage.setItem(
                'wk.settings',
                JSON.stringify({ ...s, powerUps: p, difficulty: d }),
              );
            },
            [powerUps, difficulty] as const,
          );
          await open(page, `race=1&track=${track}&laps=1&autoplay=1&simspeed=8`);
          await page.locator('table.results').waitFor({ timeout: 120_000 });
          const rows = await page.locator('table.results tbody tr').count();
          assert(rows === 4, `${rows} result rows`);
          const myTime = await page.locator('table.results tr.me td:nth-child(3)').textContent();
          assert(/\d:\d\d\.\d{3}/.test(myTime ?? ''), `no time for the player: ${myTime}`);
          done.push(`${track}/${powerUps ? 'on' : 'off'}/${difficulty}`);
        }
    assert(!errors.length, errors.join('; '));
    await ctx.close();
    return `${done.length} races finished`;
  },
);

// 3 + 4. Online: Chrome ↔ Firefox over the deployed signaling.
await check('§18.3 online: 3-lap race with 2 bots, then rematch with a track change', async () => {
  const h = await unlocked(chrome, 'autoplay=1&simspeed=3');
  const g = await unlocked(fox);
  await h.page.getByRole('button', { name: 'Gra wieloosobowa' }).click();
  await h.page.getByRole('button', { name: 'Utwórz wyścig' }).click();
  const code = (await h.page.locator('.mp-code').textContent({ timeout: 20_000 }))!;
  await g.page.goto(`${base}?autoplay=1&simspeed=3#room=${code}`);
  await g.page.locator('.lobby').waitFor({ timeout: 30_000 });
  const races: string[] = [];
  for (const [i, track] of ['Nadmorski tor', 'Neonowe Miasto', 'Żywiec', 'Kielce'].entries()) {
    if (i > 0) {
      for (const p of [h.page, g.page]) await p.getByRole('button', { name: 'Rewanż' }).click();
      await h.page.getByRole('button', { name: track, exact: true }).click();
    }
    await g.page.locator('.lobby .track-card.active', { hasText: track }).waitFor();
    await g.page.getByRole('button', { name: 'Jestem gotowy!' }).click();
    await h.page.getByRole('button', { name: 'Start!' }).click();
    for (const p of [h.page, g.page])
      await p.locator('table.results').waitFor({ timeout: 240_000 });
    const rows = async (p: Page) =>
      (await p.locator('table.results tbody tr').allTextContents()).map((r) => r.slice(2));
    const hr = await rows(h.page);
    assert(hr.length === 4, `${hr.length} rows`);
    assert(JSON.stringify(hr) === JSON.stringify(await rows(g.page)), 'results differ');
    races.push(track);
  }
  assert(!h.errors.length && !g.errors.length, [...h.errors, ...g.errors].join('; '));
  await h.ctx.close();
  await g.ctx.close();
  return `identical results on both screens: ${races.join(', ')}`;
});

await check('§18.4 online: closing a tab mid-race (§15.3)', async () => {
  const h = await unlocked(chrome, 'autoplay=1&simspeed=2');
  const g = await unlocked(fox, 'autoplay=1');
  await h.page.getByRole('button', { name: 'Gra wieloosobowa' }).click();
  await h.page.getByRole('button', { name: 'Utwórz wyścig' }).click();
  const code = (await h.page.locator('.mp-code').textContent({ timeout: 20_000 }))!;
  await g.page.goto(`${base}?autoplay=1&simspeed=2#room=${code}`);
  await g.page.getByRole('button', { name: 'Jestem gotowy!' }).click({ timeout: 30_000 });
  await h.page.getByRole('button', { name: 'Start!' }).click();
  await g.page.locator('.hud').waitFor();
  await g.page.waitForTimeout(8000);
  await h.ctx.close(); // the host leaves
  await g.page.locator('.net-banner').waitFor({ timeout: 15_000 });
  await g.page.locator('table.results').waitFor({ timeout: 240_000 });
  const last = await g.page.locator('table.results tbody tr').last().textContent();
  assert(last?.includes('—'), 'the host is not DNF');
  await g.ctx.close();
  return 'guest took over the bots and finished; host DNF';
});

// 5. Time Trial records and ghost.
await check('§18.5 time trial saves best times and shows a ghost', async () => {
  const { ctx, page } = await unlocked(chrome);
  await open(page, 'race=tt&laps=1&autoplay=1&simspeed=8&debug=1');
  await page.locator('table.results').waitFor({ timeout: 120_000 });
  const notes = await page.locator('.result-notes').textContent();
  assert(/\d:\d\d\.\d{3}/.test(notes ?? ''), `no record shown: ${notes}`);
  await open(page, 'race=tt&laps=1&autoplay=1&debug=1');
  await page.waitForFunction(() => (window as unknown as W).__session()?.tt?.ghost, null, {
    timeout: 20_000,
  });
  await ctx.close();
  return 'record saved; ghost loaded for the next run';
});

// 6. Languages.
await check('§18.6 5 languages with SVG flags, Polish default, choice persists', async () => {
  const { ctx, page } = await unlocked(chrome);
  const lang = () => page.evaluate(() => document.documentElement.lang);
  assert((await lang()) === 'pl', `default ${await lang()}`);
  const flags = page.locator('.lang-picker .lang-flag');
  assert((await flags.count()) === 5, `${await flags.count()} flags`);
  assert((await page.locator('.lang-picker svg.flag').count()) === 5, 'flags are not SVG');
  for (const [i, code] of ['pl', 'en', 'eo', 'io', 'sw'].entries()) {
    await flags.nth(i).click();
    assert((await lang()) === code, `flag ${i} → ${await lang()}`);
  }
  await page.reload();
  await page.locator('#app[data-ready="true"]').waitFor();
  assert((await lang()) === 'sw', 'choice not kept after reload');
  await ctx.close();
  return 'pl → en → eo → io → sw, kept after reload';
});

// 7. Audio.
await check('§18.7 music and sound effects play', async () => {
  const { ctx, page } = await unlocked(chrome);
  await open(page, 'race=1&laps=1&autoplay=1&simspeed=4&debug=1');
  await page.mouse.click(10, 10); // a user gesture unlocks audio
  await page.locator('table.results').waitFor({ timeout: 120_000 });
  const log = await page.evaluate(() => (window as unknown as W).__audio.log);
  for (const n of ['countdown', 'go', 'lap', 'finish']) assert(log.includes(n), `no "${n}" sound`);
  assert(
    log.some((n) => n.startsWith('music-')),
    'no music',
  );
  await ctx.close();
  return `${log.length} sounds, music: ${[...new Set(log.filter((n) => n.startsWith('music-')))].join(', ')}`;
});

await chrome.close();
await fox.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
console.log('§18.3 across different networks and §18.8 (60 fps) are checked separately.');
process.exit(failed.length ? 1 : 0);
