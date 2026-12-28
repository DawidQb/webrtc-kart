# WebRTC Kart

An original arcade kart racer for the browser. Race 3 AI karts, chase your own ghost in Time
Trial, or race a friend online 1v1 (plus 2 AI karts) over a peer-to-peer WebRTC connection.

- **Tracks**: Coastal Circuit (a seaside circuit with a jump), Neon City (a night-time
  figure-8 with a bridge), Żywiec (an autumn mountain town, with a dam crossing), Kielce (a
  spring lap through the city and down into an old quarry), Pigeon World (an old town square at
  ten times life size, full of strutting, cooing and flying pigeons, collared doves, nests and
  spilled grain), Baltic (the pier and beach of Sopot at true scale, where a sunny first lap ends
  in a storm that floods the road), Malta (twenty sights of Malta, Gozo and Comino in their
  order, from morning to the fireworks of a festa; on the second lap the Azure Window falls),
  Living Paintings (a museum at night, where one drives through golden frames into eight famous
  pictures; at midnight they get mixed), Reef and Deep (from a coral reef through a shipwreck
  into the dark trench, over a whale's back and up a blue hole, with a colony of clownfish whose
  schools carry karts along) and three real towns at true
  scale, built from open map data ([sources](scripts/real-map/README.md)): Żywiec (one 5.3 km lap
  from the Rynek to Sporysz and Grojec and back through the castle park), Kielce (one 8 km lap
  down Sienkiewicza, round the bus station, and by Galeria Korona, Słoneczne Wzgórze and Galeria
  Echo back to the Rynek; once more as _Kielce High-Res_, round Plac Artystów to Kiełek the boar,
  with photographed materials, sky and house fronts, [from here](scripts/kielce-hd/README.md)) and Berlin-Neukölln (one 9 km lap from Hermannplatz down Reuterstraße and
  Sonnenallee, through old Rixdorf, along Karl-Marx-Straße and over the runway of Tempelhofer
  Feld).
- **Drivers**: twelve figures of Polish history, art and folklore, among them a winged hussar,
  Copernicus, Maria Skłodowska-Curie, the Wawel dragon, a Jukac from Żywiec and a witch of Łysa
  Góra. The bots are drawn from the rest.
- **Driving**: drifting with two-stage mini-turbos, boost pads, jumps, kart bumping.
- **Power-ups** (can be switched off): turbo, oil slick (drop it or throw it), homing puck, bubble,
  grappling hook, spring, magnet, boomerang, ghost, chameleon (a fake item box), swap, pocket ramp.
- **AI**: easy, normal or hard.
- **Online**: room code or link, a lobby where the host picks the settings, smoothed remote
  karts, rematch, and graceful handling of a disconnect.
- **Languages**: Polish (default), English, Esperanto, Ido and Swahili.
- **Sound**: generated music and sound effects, with separate volume controls.
- **Controls**: keyboard, gamepad, or two thumbs on a phone.

The design is described in [PRD.md](PRD.md).

## Playing

The deployed site is protected by a password. You enter it once on the unlock page, and the
browser remembers the key.

|                       | Keyboard  | Gamepad (standard mapping) |
| --------------------- | --------- | -------------------------- |
| Accelerate            | W / ↑     | A / RT                     |
| Brake / reverse       | S / ↓     | B / LT                     |
| Steer                 | A D / ← → | Left stick / d-pad         |
| Drift (hold)          | Space     | RB                         |
| Use power-up          | Shift / E | X / LB                     |
| Pause (online: leave) | Esc       | Start                      |

**On a phone** (held sideways) the kart accelerates by itself. The left thumb steers: put it down
anywhere on the left and slide it sideways. The right thumb has the drift, power-up and brake
buttons. A gamepad connected to the phone replaces them. The race pauses when the phone is turned
upright or the game goes to the background (not online).

**Online**: one player clicks _Multiplayer → Create race_ and sends the 4-letter code or the
link. The friend opens the link (or types the code). In the lobby the host picks the track,
difficulty and power-ups, the friend presses _I'm ready!_, and the host starts.

## How it is built

- TypeScript, [Three.js](https://threejs.org), [Vite](https://vite.dev); no framework.
- The simulation runs at a fixed 60 Hz, and rendering interpolates between steps. Physics, AI,
  race rules and items are plain TypeScript in `src/game` and are unit-tested without a browser.
- **Networking** (`src/net`):
  - [Supabase](https://supabase.com) Realtime _Broadcast_ is used **only** to find each other
    and exchange the WebRTC offer, answer and ICE candidates. It is closed as soon as the peers
    are connected.
  - Game traffic goes directly between the two browsers over two DataChannels: kart states
    (binary, unreliable, 30 Hz) and events (JSON, reliable).
  - Each player simulates their own kart; the host also simulates the bots and decides the
    results.
- **Password protection** (`scripts/encrypt-site.ts`, `src/unlock`): the built game is
  encrypted with AES-GCM using a key derived from the password (PBKDF2). GitHub Pages serves
  only a small unlock page and the encrypted payload. The password is never stored in the repo.
- **Packs** (`packs/`, `src/util/pack.ts`): the pictures of a track that has many. Each pack is a
  file of its own (encrypted, too), downloaded when the track is picked and then kept by the browser.

```
src/game     simulation, AI, items, race session, rendering helpers
src/tracks   track geometry, meshes and scenery
src/net      signaling, WebRTC connection, protocol, lobby, race sync
src/audio    WebAudio engine, sound effects, generated music
src/ui       menu, HUD, overlays, multiplayer panel
src/i18n     translations (pl, en, eo, io, sw)
src/unlock   the password page
```

## Local development

Requires Node 24.

```sh
npm ci
npm run dev          # http://localhost:5173/webrtc-kart/
```

Without Supabase configuration, online play uses **local mode**: open the game in two tabs of
the same browser, then create a race in one and join from the other. To force local mode even
when Supabase is configured, add `?signal=local`.

Useful URL parameters (development and tests):

| Parameter                          | Effect                                            |
| ---------------------------------- | ------------------------------------------------- |
| `?race=1`, `?race=tt`              | Skip the menu: race vs AI, or Time Trial          |
| `?track=coastal`, `zywiec-real`, … | Track for `?race` (ids: `src/tracks/types.ts`)    |
| `?laps=N`                          | Shorter races (also online, on the host)          |
| `?autoplay=1`                      | The autopilot drives the player                   |
| `?simspeed=N`                      | Simulate N times faster (slow test machines)      |
| `?debug=1`                         | Expose `window.__session()` and `window.__audio`  |
| `?touch=1`, `?touch=0`             | On-screen controls on or off, whatever the device |
| `?signal=local`                    | Same-browser signaling (two tabs)                 |
| `?nobackdrop=1`                    | Don't render the menu's 3D backdrop               |
| `?cam=x,y,z,yaw,pitch`             | Free camera for looking at a track                |

### Tests

```sh
npm test             # unit tests (Vitest)
npm run lint         # ESLint + Prettier
npm run e2e          # browser tests in Chrome, including the encrypted site
npm run e2e:browsers # the same in Firefox and WebKit (Safari's engine)
```

First run `npx playwright install chromium firefox webkit`. The e2e tests use a throwaway
password (`e2e-test-password`), never the real one.

Online play is tested at three levels:

1. Two full race sessions over fake WebRTC channels with simulated latency and packet loss
   (`tests/online-race.test.ts`).
2. Two tabs in one browser over real WebRTC (`e2e/multiplayer.spec.ts`).
3. Two different machines/networks (by hand).

## Deployment

Every push to `main` runs the tests, builds the site, encrypts it and deploys it to GitHub
Pages (`.github/workflows/deploy.yml`). The repository needs these **secrets** (_Settings →
Secrets and variables → Actions → New repository secret_):

| Secret                                                        | Value                                                           |
| ------------------------------------------------------------- | --------------------------------------------------------------- |
| `SITE_PASSWORD`                                               | The password for the site. The build refuses to run without it. |
| `VITE_SUPABASE_URL`                                           | Supabase project URL, e.g. `https://xxxx.supabase.co`           |
| `VITE_SUPABASE_ANON_KEY`                                      | Supabase _publishable_ key (`sb_publishable_…`)                 |
| `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` | Optional TURN relay for strict networks                         |

The Supabase URL and publishable key are public by design. Like the rest of the game, they end
up inside the encrypted payload. _Settings → Pages_ must use **GitHub Actions** as the source.

### Supabase

Realtime Broadcast works with the default settings: no tables or policies are needed for the
game. Free projects pause after about a week without activity, so a scheduled workflow
(`.github/workflows/supabase-keepalive.yml`) reads one row every 4 days. It needs this table,
created once in the SQL editor:

```sql
create table public.keepalive (id int primary key);
insert into public.keepalive values (1);
alter table public.keepalive enable row level security;
create policy "anyone can read keepalive" on public.keepalive
  for select to anon using (true);
grant select on public.keepalive to anon;
```

If the keepalive run fails, the project was probably paused: use _Restore project_ in the
Supabase dashboard.

### Changing the password

Update the `SITE_PASSWORD` secret, then re-run the _Deploy_ workflow. Old remembered keys stop
working, and players see the unlock page again.
