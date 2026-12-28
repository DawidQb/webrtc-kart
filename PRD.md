# WebRTC Kart — Product Requirements Document

Status: agreed design, v1 · Date: 2026-12-13

## 1. Summary

**WebRTC Kart** is a browser-based arcade kart racer: an original game in the kart-racing genre (no characters, art, music, tracks or names from existing games). You play solo against AI karts or online 1v1 with a friend, with 2 AI karts in the race. Multiplayer is peer-to-peer over WebRTC. Supabase (free tier) is used **only** for signaling. The site is hosted on GitHub Pages behind a password, and the deployed game is encrypted so it cannot be opened without that password.

## 2. Goals / Non-goals

**Goals**
- Fun, simple 3D arcade racing on desktop browsers.
- Solo play (AI race, Time Trial) and online 2-player play via room code / link.
- 6 tracks, power-ups (with an option to turn them off), generated sound and music.
- 5 UI languages, Polish by default.
- Zero hosting cost: GitHub Pages + Supabase free tier.

**Non-goals (v1)**
- Local split-screen.
- More than 2 human players.
- Reconnecting into a race in progress.
- Anti-cheat, accounts, leaderboards, server-side storage.
- Catch-up mechanics (no position-weighted items, no AI rubber-banding).
- Extra camera views (no look-behind).

## 3. Tech stack

| Area | Choice |
|---|---|
| Language / build | TypeScript + Vite |
| Rendering | Three.js, low-poly, flat shading, all geometry procedural (no model files) |
| Physics | Hand-written arcade kart physics (no physics engine) |
| UI | Plain DOM overlays (no framework) |
| Networking | Native `RTCPeerConnection` + DataChannels |
| Signaling | `@supabase/supabase-js` Realtime **Broadcast** channels only |
| Audio | WebAudio: synthesized SFX + built-in step sequencer for music |
| Tests | Vitest |
| Hosting | GitHub Pages via GitHub Actions |

## 4. Access protection

- Free GitHub Pages requires a **public repo**, so the source code is public. The password protects the **hosted game** (including the Supabase config inside it), not the source.
- **The password is never committed in any form.** It is stored only as the GitHub Actions secret `SITE_PASSWORD`.
- Build pipeline: `vite build`, then the whole bundle is packed and encrypted with **AES-GCM**, using a key derived from the password with **PBKDF2-SHA256, ~600k iterations, random salt**. Only the ciphertext + a small unlock page are deployed.
- Unlock page (outside the encrypted bundle): very simple. It shows the title "WebRTC Kart", a password field and an unlock button ("Odblokuj" by default, or in the language previously chosen in this browser). A wrong password shakes the form and shows a short error.
- After a successful unlock, the derived key is stored in `localStorage`, so the user does not retype the password in this browser. Decryption happens in the browser, and the decrypted game is loaded from memory (blob URLs / injected modules).

## 5. Game modes

Main menu: **Race vs AI**, **Multiplayer**, **Time Trial**, **Settings**, language flags, and a toggle **"Power-ups: on/off"** that applies to Race vs AI (in multiplayer the host sets it).

After **Start!** (online: on both devices) a **loading screen** with the track's picture and name covers the page until the race's first frame is drawn, so the countdown is never missed in a solo race.

### 5.1 Race vs AI (solo)
- You + **3 AI karts**, 3 laps, track of your choice, AI difficulty Easy / Normal / Hard (default Normal), power-ups on/off.

### 5.2 Multiplayer (online 1v1)
- 2 humans + **2 AI karts** (simulated by the host).
- The host clicks "Create race" and gets a short room code (e.g. `KX7P`) and a copyable link `…/#room=KX7P`. The guest opens the link (after unlocking) or types the code.
- The host chooses the track, power-ups on/off and AI difficulty. The guest sees the settings live.
- The results screen has **Rematch**: the host may change the track/settings first, and both players must press Rematch to start.

### 5.3 Time Trial
- Solo, no bots, no items. Best lap and best race time are saved per track in `localStorage`.
- A **ghost**: a translucent kart replaying your best lap on that track (position/rotation samples saved locally).

## 6. Race rules

- **3 laps**, a 3-2-1-GO countdown, and checkpoints to validate laps (no shortcut skipping).
- **Starting grid**: random order each race, 2-wide staggered rows behind the line.
- **Finish**: after crossing the line, your kart switches to autopilot (AI driving) and your place is shown. Results appear when **all humans** have finished. Bots still racing are placed by their current race position.
- MP timeout: 30 s after the first human finishes, the remaining human is marked DNF.
- Results screen: places, names, total times, best lap.
- **Esc**: in solo and Time Trial it pauses (Resume / Restart / Quit to menu). In MP there is no pause, only a "Leave race" overlay while the race continues.

## 7. Karts & handling

- All karts have **identical stats** and differ only by driver, color and name.
- Drivers: 12 figures of Polish history, art and folklore, at least two each from Żywiec (a Jukac, Archduke Karl Stephan) and the Kielce region (a witch of Łysa Góra, Henryk Sienkiewicz). Only historical figures and traditional legends: no characters owned by anyone. Bots are drivers the players did not pick, under the drivers' own names.
- Player: a name (max 12 chars), a driver and one of ~8 kart colors, all remembered in `localStorage`. In MP, if both players pick the same color, the guest's color is changed automatically.
- Bot names (the same in all languages): Bolek, Zenek, Grażyna, Mietek.
- Arcade handling:
  - Accelerate, brake/reverse, steer.
  - **Drift** (hold while turning) builds a 2-tier mini-turbo (blue, then orange sparks) that boosts on release.
  - Boost pads.
  - The ramp gives airtime.
  - Off-road surfaces slow you down.
  - Walls bounce the kart back with a speed loss.
  - Karts bump each other. In MP, each client applies the push only to its own kart.
- Camera: chase cam only.

## 8. Power-ups

- Item boxes are placed in rows on each track. A box respawns ~3 s after being hit. A kart holds 1 item at a time.
- **Equal random odds**, no position weighting:
  - **Turbo**: a short speed burst.
  - **Oil slick**: a tap drops it behind your kart; holding the button throws it ahead. A kart that drives over it spins out.
  - **Homing puck**: flies to the kart directly ahead and spins it out.
  - **Bubble**: for 6 s it stops one hit; bursting, it pushes the karts around away.
  - **Grappling hook**: catches the kart ahead (up to 60 m) and pulls the two together; its driver can shake it off by steering hard from side to side.
  - **Spring**: the kart leaps over oil, pucks and rivals; a clean landing gives a small boost.
  - **Magnet**: for 5 s it takes item boxes from right across the road and draws the kart along behind a rival.
  - **Boomerang**: flies out and back and can hit on both ways; caught, it can be thrown again (3 throws at most).
  - **Ghost**: for 4 s the kart passes through karts, oil and missiles, but can't use anything against the others.
  - **Chameleon**: leaves a fake item box behind. What gives it away: it turns the other way round.
  - **Swap**: after a 1 s warning, changes places with the kart directly ahead (up to 120 m); a bubble or a ghost prevents it.
  - **Pocket ramp**: puts a ramp on the road ahead for 20 s, for everyone.
- With nobody in reach, a hook or a swap gives a small boost instead, so that they are worth something to the leader too.
- **Warning**: the target of a puck, a hook or a swap sees it on the HUD (for a puck with an arrow showing the side it comes from) and hears beeps, the quicker the nearer it is.
- After a spin-out a kart flickers and nothing can hit it for 2 s.
- The HUD names the power-up in hand and says in one line what it does.
- In MP, the device that owns a kart decides whether that kart was hit, hooked or swapped.
- When power-ups are off, there are no item boxes; boost pads and drift boosts remain.

## 9. AI

- Bots follow waypoints along the racing line with some per-bot variation, use drift and items, and avoid obstacles in a basic way.
- 3 difficulties (Easy / Normal / Hard) change top speed, cornering precision and how quickly they use items.
- No rubber-banding.

## 10. Tracks

All tracks are spline-based roads with elevation, procedurally modeled, with a minimap shape and a racing-line waypoint set. Target lap time is ~45–60 s (Kielce and the Baltic are longer on purpose: ~60–75 s; the museum of living paintings and the reef ~75–90 s; Malta takes ~3 min over two laps; the true-scale towns are a single lap: Żywiec ~4 min, Kielce ~6 min, Neukölln ~7 min).

1. **Coastal Circuit**: sunny, with grass, sand, sea and simple trees. Features a hairpin, an S-curve section, one ramp/jump, 2 boost pads, 2 rows of item boxes, off-road grass and barriers on the outer edges.
2. **Neon City**: night with glowing road edges. Tighter, more technical corners and a **figure-8 layout with an overpass bridge** (the physics follows the road's height, so the bridge and the underpass work correctly). It also has boost pads and item rows.
3. **Żywiec**: a golden-hour autumn lap inspired by the town of Żywiec in the Beskid mountains (the layout is invented; the landmarks look like the real ones). It starts on the cobbled Rynek (market square; the cobbles are visual only), goes round the town-hall block, through the castle park's S-bends, out of town along the lakeshore, then **across the dam**: a long straight on the dam crest with Lake Żywiec on one side and a drop to the river valley on the other, before the hill back down into town. 2 boost pads (one leading onto the dam) and 2 item rows (Rynek, lakeshore). Detailed landmarks (town hall, bell tower, co-cathedral, Old Castle, Chinese House), autumn forest, a mountain backdrop and its own highland-folk music. No beer branding of any kind.
4. **Kielce**: a spring May-morning lap through the centre of Kielce (the layout is invented and lightly condensed; the buildings look like the real ones). It starts on **Castle Hill**, the high point of the lap, past the Palace of the Kraków Bishops and the Cathedral, drops to the **Rynek**, then runs the length of **Sienkiewicza Street**, the city's promenade: a long, gently falling, mostly straight boulevard with a **dip over the Silnica bridge**. It then turns south into **Kadzielnia**, down into the old limestone quarry, winding between its walls past the Szmaragdowe pond and Skałka Geologów, and climbs back through the parks to Castle Hill. The roads are a little narrower than on the other tracks (city streets), the Rynek and Sienkiewicza are paved in red and grey granite setts (visual only), and the lap is the longest: ~1.6 km, ~60–75 s. 2 boost pads (one on Sienkiewicza) and 2 item rows (Rynek, Kadzielnia).
5. **Żywiec at true scale** (`zywiec-real`; its display name was chosen by the owner): the real town as it is, 1:1, on a clear August afternoon. One lap of ~5.3 km (~4 min), so a race is a **single lap** by default. It starts on the **Rynek**, goes down Komorowskich Street to the Rybarski roundabout, along Kopernika over the level crossing and **Most Sporyski** (over the Koszarawa, between its two white steel arches) into **Sporysz**, with its houses, gardens and power lines, climbs the foot of **Grojec** (the high point), drops past the **amphitheatre** and its white membrane roof, crosses the river again on the arched **footbridge**, and comes back through the castle park (Aleja Lipowa, the Chinese House), the castle gate and Kościuszki Street. The streets, ~5,500 buildings, the river, woods, heights and the skyline of the Beskids (Skrzyczne, Żar, Pilsko, Romanka, Babia Góra) come from open map data, credited in the menu; façades are typical rather than exact. The landmarks (town hall, bell tower, co-cathedral, Old and New Castle, Chinese House, amphitheatre, St Florian's fountain, both bridges) are modelled after photographs, on their real sites. A regional train runs on line 97. Shops with plain trade names (bakery, chemist, …), parked cars and spectators line the road, all of them behind the barriers. 9 boost pads and 11 item rows. No beer branding of any kind.
6. **Kielce at true scale** (`kielce-real`; its display name was chosen by the owner): the real city as it is, 1:1, on a clear August afternoon. One lap of ~8 km (~6 min), so a race is a **single lap** by default. It starts on the **Rynek**, passes the town hall, runs down the whole of **Sienkiewicza Street** (setts, curled lamps, flower tubs, balconies) by **Plac Artystów** and over the Silnica to the railway station, goes round the **bus station** (the round hall under its dome of skylights, as rebuilt in 2020), along Czarnowska and IX Wieków Kielc, north on Warszawska by **Galeria Korona** and the university of technology, over the S74 to Szydłówek, through the tower blocks of Słoneczne Wzgórze on **Orzeszkowej Street**, and back down al. Solidarności by **Galeria Echo** and along Bodzentyńska. The streets, ~4,100 building parts, woods, heights and the skyline of the Świętokrzyskie Mountains (with the mast on Święty Krzyż) come from open map data, credited in the menu; façades are typical rather than exact. The landmarks (town hall, bus and railway stations, Holy Cross church, both malls, the former synagogue, the bishops' palace, the cathedral and its belfry, the boar on Plac Artystów) are modelled after photographs, on their real sites. Shops with plain trade names (bakery, chemist, …), parked cars and spectators line the road, all of them behind the barriers. 13 boost pads and 16 item rows. No shop brands beyond the names of the two malls.
7. **Neukölln at true scale** (`neukoelln-real`; its display name was chosen by the owner): the Berlin district as it is, 1:1, on a clear August afternoon. One lap of ~9 km (~7 min), so a race is a **single lap** by default. It starts on **Hermannplatz**, between the department store and the market with the golden dancing couple, takes Weserstraße and Reuterplatz to cobbled **Reuterstraße**, turns left at its **crossing with Sonnenallee** (the pale blue corner house, its ground floor boarded up as in October 2026, a barber and a sweet shop next door), follows **Sonnenallee** with its green middle and its German and Arabic shop boards to Hertzbergplatz, goes round **Richardplatz** in old Rixdorf, up **Karl-Marx-Straße** by the old post office, the **town hall** and the Neukölln Arcaden, over Flughafenstraße, Hermannstraße and Herrfurthplatz to **Tempelhofer Feld** (the north runway, the taxiway, kites, gardens in crates), and back on Columbiadamm by the **Şehitlik mosque** and through the Hasenheide park. The streets, ~6,300 building parts, ~23,000 trees, heights and the skyline (with the television tower) come from open map data, credited in the menu; façades and shops are typical rather than exact, and shop names are generic words. The landmarks are modelled after photographs, on their real sites. 15 boost pads and 19 item rows, and its own song: techno (an acid line over a four-on-the-floor kick) and Arabic rhythms (maqsum and saidi on a goblet drum under a fiddle tune in the hijaz scale) take turns every four bars, and play together at the end. No brands beyond the names of the department store and the mall.
8. **Pigeon World** (`pigeons`; its display name was chosen by the owner): an old town square on a spring morning as a pigeon sees it, about ten times life size, on a **short lap** (~1.1 km, ~45 s) raced over the usual **three laps**. The road goes through a giant poppy-seeded **bread ring**, through a **nest** the size of a house (one great egg rocks, from the other a chick looks out), under a wire full of collared doves, up onto the **tiled roofs** (aerials, chimneys with nests of eggs and chicks, a ginger cat who only watches; one ramp), down past the **dovecote**, a granny on a bench throwing grain, a burst sack of wheat and the monument to the pigeon post, and round the fountain. About 270 birds of ten kinds: town pigeons (blue bar, chequer, red, white, pied), fantails, pouters, wood pigeons, **Eurasian collared doves** (slim, sandy, a black half-collar) and chicks. They walk with bobbing heads, peck, court, brood and perch; gangs sitting **on the road take off before the karts come** and return when all is quiet; others leave the barriers as a kart passes; flocks wheel, tumblers turn somersaults, and homing pigeons with letters fly the lap itself. The birds are visual only (they never touch the karts, and each player sees their own). 2 boost pads and 2 item rows.
9. **Baltic** (`baltic`; its display name was chosen by the owner): the pier at **Sopot** and the beach beside it, at true scale, in a race over the usual **three laps** (~1.6 km, ~70 s each) during which **the weather turns**. The lap goes from the square with its two red-roofed pavilions and curved colonnade along the whole **wooden pier** (511.5 m in reality; ours follows its real line, but is wider, 13 m with the edges against ~10 m), round its head and along the marina's breakwater, back to the beach over a **floating pontoon** (invented; it rides on the waves), then along the water's edge between windbreaks, past the church, under the glazed passage over Parkowa Street, by the **lighthouse** (it flashes 0.3 s every 4 s, as in reality) and back. Shore, ~480 houses, lawns and the marina's quays come from open map data; the landmarks (Grand Hotel, spa house, balneological institute with the lighthouse, pavilions) are modelled after photographs.
   - **Lap 1 is a July day**: bathers, windbreaks, wicker beach chairs, sails, gulls (one steals chips). On **lap 2** clouds come, the swell grows, people go home. **Lap 3 is a storm**: rain, waves of 2.5 m (the highest known off Gdańsk were nearly 4 m), and the sea **1.44 m above its mean**, the record at the Gdańsk gauge (November 2004; a tide staff at the pier's head shows it).
   - The storm **floods the road along the beach**, where deep water slows a kart to a crawl. A **boardwalk on piles** leaves the lap before the beach and joins it again behind it: ~60 m longer, so slower in fine weather, and ~7 s quicker in the storm. The flag at the fork is white or red, as on Polish beaches. Bots work out which way is quicker (easy ones often guess).
   - In the storm waves **break over the pier and the breakwater**, always at the same places in turn, each rising behind the railing for about a second before it lands; one that hits pushes a kart sideways.
   - The weather depends on how far the leader has got, never goes back, and is the same for both players online; the waves follow the race clock (dispersion relation for the real depth, breaking in shallow water). 2 boost pads (the one on the sand does nothing under water), 4 item rows (one on the boardwalk). It has its own sea sounds (surf, gulls, wind, rain) and a shanty.
10. **Malta** (`malta`; its display name follows the owner's): a tour of the islands in a race of **two laps** (~4.3 km, ~3 min each). Distances are shortened freely, but **twenty sights come in the order of a real tour**: the Triton Fountain and the City Gate (start), Republic Street under its painted enclosed balconies (_gallariji_), St John's Co-Cathedral, the Upper Barrakka with the saluting battery, Fort St Angelo across the harbour, Marsaxlokk with its _luzzu_ boats, the Blue Grotto, Ħaġar Qim under its tent, the Dingli Cliffs with the white radar ball, Mdina, the Mosta Rotunda with the bomb of 1942 that did not go off, the film village in Anchor Bay, the Red Tower, the **Gozo ferry** (one drives up the stern and jumps off the bow), Ġgantija with the giantess of the legend, the Citadel, the **Azure Window**, the **Blue Lagoon** on Comino (the road runs under water, which slows a kart a little), St Julian's with its tower block, and Valletta's skyline with the Carmelite dome from Sliema. On the way: old yellow buses, cats, prickly pears, salt pans, a windmill, pastizzi stands. All of it is modelled by hand after photographs, without shop brands.
   - **The Azure Window falls on the last lap**, as it did on 8 March 2017 (the pillar gave way first): it begins when the first of the people is 110 m before it, as it comes into sight, and four boulders stay on the road, with a way round them wide enough for two karts. They are solid; bots steer round them. The first lap leads under the whole arch.
   - **The race is one day**: morning in Valletta, noon on the cliffs, sunset at the Window, lamps in St Julian's, and at the end the fireworks of a festa. The eight guns of the battery fire as the first player passes, church bells ring in three towns.
   - 5 boost pads, 7 item rows, one ramp, and its own song (a quick fiddle tune in A minor over a village band's oom-pah).
11. **Living Paintings** (`paintings`; its display name follows the owner's): a museum at night. Its halls are joined by golden frames, and one drives **through the canvas**, which ripples, into **eight pictures**, each a world of its own drawn by a shader in its painter's manner: van Gogh's _Starry Night_ (turning strokes), Hokusai's _Great Wave_ (woodcut; the road rides the swell, the great wave rears over it with claws of foam), Seurat's _La Grande Jatte_ (dots; people stroll, boats sail), Matejko's _Battle of Grunwald_ (varnished oils; two armies to the horizon, riders gallop beside the road), Klimt (gold leaf, the Tree of Life, the Kiss), Munch's _Scream_ (every few seconds the scream runs through the bridge as rings one can see and shoves the karts), a notebook of Leonardo's (ink on paper; flying machines, a Vitruvian Man astride the road) and Mondrian (blocks and lines; squares run along the road to the beat, after _Broadway Boogie-Woogie_). Between them, under a skylight full of stars and in the light of the picture lamps: portraits whose eyes follow the karts, Stańczyk in his armchair, statues and armour, the painters' attic with giant brushes and paint all over the floor. The clock over the start goes towards midnight as the race goes on; at the start of the **last lap** it **strikes twelve and the pictures get mixed**: each has the sky of another, and people and things from the others wander in. The music is built on the Promenade from Mussorgsky's _Pictures at an Exhibition_. Only paintings in the public domain appear, all modelled by hand. Physics: `src/tracks/paintings/night.ts`; rooms: `rooms.ts`; painters: `brush.ts`.
12. **Reef and Deep** (`reef`; its display name follows the owner's): a drive over the bottom of the sea, down into the dark and up again. It leads from a coral reef in the sun, through a kelp forest and the hull of a sunken galleon, down along a wall into a **trench** 46 m below, where only fish, lanterns and the karts' headlamps shine; from there **over the back of a swimming whale** (which rises and sinks under the wheels), in a spiral up the **Blue Hole** round a whirl of silver fish, and through the anemone garden home.
   - **A whole colony of clownfish** of four kinds, with a part of their own in the race: families in every anemone watch the karts and dive in as they come near; a crowd of them does the wave at the start; lantern bearers light the trench and turn a somersault for whoever passes; one is the captain of a bathyscaphe. **Schools in the shape of an arrow swim along the lap and are boost pads that move**: a kart that gets into one is carried along. They are where the race time puts them, so they are the same on both devices.
   - On the **last lap** (for a one-lap race, half way) it becomes night and the **corals spawn**: they glow, pink eggs rise, there are six schools instead of three and every kart gets an escort of thirteen.
   - 5 boost pads, 7 item rows, one ramp. A calypso in D that turns to the minor in the deep; whale song, snapping shrimps up on the reef and a hum in the deep. Physics: `src/tracks/reef/tide.ts`; stretches: `zones.ts`; clownfish: `colony.ts`.
13. **Kielce High-Res** (`kielce-hd`; its display name was chosen by the owner): Kielce at true scale once more, on the same lap, drawn as close to photographs as the game gets; `kielce-real` stays as it is. Materials, sky, light and leaves are photographed (Poly Haven, CC0). Twenty-two pictures of house fronts of the **Rynek** and **Sienkiewicza** (among them the theatre, the bank, Hotel Versal and Hotel Bristol) are straightened from photographs of the real ones on Wikimedia Commons, credited in the menu, without people or number plates; each of them is modelled after its photograph, piece by piece: cornices on brackets, pillars and columns with their capitals, balconies of iron and of stone, balusters, pediments, arcades and gateways, window bars and the joints of the stones, while the photograph gives the colours; Hotel Versal and no. 19 have their copper domes. The other near walls get windows, cornices, balconies and lit shop rooms in relief, the malls and the town hall follow photographs, and cars and trees have more detail. By day glass shows the sky and the street in it, hardly what is behind. The blocks of flats of **Słoneczne Wzgórze** have the colours of the real ones, staircase by staircase, with loggias, doors and lift houses, and between them lawns, trees, shrubs, benches and playgrounds; the church of Saint Hedwig rises over them. Round the bend of **Orzeszkowej** the painted blocks, the school with its gym, the college and its iron fence and the yellow railings follow photographs of the street. The students' hostels of the **Politechnika** have their real colours too, with glazed staircases, and at the corner of Warszawska stands its gate, a sandstone pyramid split in two, with the main building behind it. Before **Galeria Korona** lies its sunken plaza: a ramp and steps from the south and broad steps from the north lead down to the lower entrance, a bridge over the way between them to the middle one. **Sienkiewicza** and the Rynek have their lamps that roll up into a spiral, and their shops thirty different signs: painted boards, lit plastic boxes, letters on the wall, names on awnings, signs on iron arms, in ten fonts. The shopping pavilions there have shop windows and signs too. Zebra crossings, their signs, traffic lights (always green for the race), the lines on the side streets, street lamps, noise barriers, petrol stations and flowerbeds stand where the map has them. Roofs have chimneys, dormers, aerials, gutters and vents. On the pavements stand the bins, benches, bicycle stands, hydrants, parking meters and parcel lockers of the map, and made-up scooters, cabinets and covers; walls have posters, graffiti and the streaks of drops that run down from the ends of sills and from leaking gutters (each run is simulated, no two houses are as dirty), roads patches and oil, lawns worn paths. Under balconies and cars, in gateways and at the foot of walls it is darker. Nearly 700 spectators (in `kielce-real` 400) stand by the road, with faces, hair and clothes; some wear yellow and red, wave flags, hold up scarves or film the race. Shadows reach 230 m down the street. The goal is 1.5–2 million triangles a frame at most and 60 fps on a typical laptop: where the GPU can't keep up, less is drawn (see Graphics below). Phones and tablets get a **lighter form** of it, for their browsers close a page that takes too much memory: smaller pictures, relief only on the walls right at the road and up to 70 m away, plainer lamps and roofs (with a test that keeps its textures under 180 MB and its geometry under 215 MB). Whatever the GPU has is let go of, so that the pack is opened anew for each race. Its pictures (~33 MB, at most 80) are a **pack**: a file of its own, encrypted like the game, downloaded when the track is picked and then kept by the browser. Online, both players download it in the lobby before they can start.

**Graphics** (section added after v1): the settings offer three. **Automatic** (the default) begins with everything. Where frames stay slow (under 45 fps over 1.5 s) it leaves things out, a step at a time, and several steps at once where one hardly helped: first the shade in the nooks of Kielce High-Res, then the resolution drops to one dot per pixel (on a very big screen fewer), then the strain goes up in three steps: far-reaching shadows get shorter, near detail ends sooner, shadow maps get coarser, pictures are no longer kept sharp at a slant, and at last only the karts and what they drop throw shadows. If even that is not enough, the resolution goes down to about 960 × 540. The first two seconds of a track do not count; frames longer than half a second do, when several come in a row. What a track was found to need is remembered until the page is closed; another track starts afresh. **Full** leaves nothing out. **Light** starts with the least at once, at no more than about 1280 × 720 dots, and builds the big tracks in the lighter form they have on phones; computers with 4 GB of memory or less get that form with the automatic graphics as well. The game asks the browser for the faster GPU of a computer that has two. Where the browser draws without any GPU, a note in the menu says how to turn it on (until it is put away); where it can't draw at all, the same advice stands in place of the game.

## 11. HUD

- Race position (1st–4th)
- Lap x/3
- Race timer + lap splits
- Item slot
- Minimap with all karts
- Drift-boost spark indicator on the kart

## 12. Audio

- **SFX** (synthesized): engine sound whose pitch follows speed, drift screech, mini-turbo, boost, item pickup and use, spin-out, wall hit, countdown beeps, finish.
- **Music** (generated in code by a step sequencer, chiptune/synth style): a menu theme + one loop per track, ~30–60 s each, looping seamlessly. All original.
- Settings: separate **Music** and **SFX** volume sliders + a mute toggle, saved in `localStorage`.

## 13. Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate | W / ↑ | A / RT |
| Brake / reverse | S / ↓ | B / LT |
| Steer | A D / ← → | Left stick / D-pad |
| Drift | Space | RB / R1 |
| Use item (hold: throw oil ahead) | Shift / E | X / LB |
| Pause / menu | Esc | Start |

**Touch** (phones and tablets; section added after v1): the kart accelerates by itself. The left thumb steers with a slider that appears where it comes down and whose middle follows it past the end; the right thumb has drift (a drift pressed a moment before the turn waits for it), power-up (the button is the item slot) and brake / reverse. A connected gamepad replaces the thumbs. Phones are held sideways: upright, a solo race waits behind "turn your phone". A solo race pauses when the page goes to the background. The list of tracks scrolls by itself, with buttons at its ends, so that Start and the settings beside it stay in reach however many tracks there are (on a computer, too). The HUD moves to the top, clear of the thumbs, the notch and the home bar. Shadow maps are half as wide, and an even 30 fps (Low Power Mode) doesn't lower the resolution. The three real towns have smaller pictures there (the map of the ground, walls, trees and signs, all half as wide), and they and the reef let go of what the GPU has; tests keep the textures and the geometry of `kielce-real` and `reef` small as well.

## 14. Internationalization

- Languages: **Polski (default)**, English, Esperanto, Ido, Kiswahili. The default is always Polish (the browser's language is ignored).
- Each language is one file (`src/i18n/<code>.ts`) with the same keys, ~60–80 strings.
- The language picker uses **custom-drawn SVG flags** with the language name on hover:
  - Poland
  - United Kingdom (English)
  - the green Esperanto star flag
  - the official Ido flag (design to be verified while building)
  - **Tanzania** (Swahili)
- The picker is on the main menu and in Settings, and the choice is saved in `localStorage`.
- In MP, each player's UI is in their own language. No text that depends on the language is sent over the network.
- Translations are written by the developer (Claude). Ido and Swahili may read unnaturally and can be corrected later.

## 15. Networking

### 15.1 Signaling (Supabase, minimal)
- Only **Realtime Broadcast** on a public channel `room:<CODE>`. No database tables, auth or edge functions.
- Messages: `join`, `offer`, `answer`, `ice`. The channel is used only until the DataChannels open, then the client unsubscribes.
- The host's room is valid only while the host's page is open.
- ICE servers: public STUN (Google). An optional TURN server can be set through build config (`VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL`) and is not used by default.
- Verified 2026-12-13: Broadcast between two anonymous clients works on the target project with the publishable key and default settings.

### 15.2 Game traffic (WebRTC)
- **`state` channel**: unordered, unreliable (`maxRetransmits: 0`). It carries kart state (position, rotation, velocity, drift/boost flags) at ~20–30 Hz. Each player is authoritative over their own kart. The host also sends bot states.
- **`events` channel**: reliable, ordered. It carries the lobby settings, player info (name/driver/color), ready/rematch, countdown start (host-timed), checkpoint/lap/finish, item pickup/use/hit, and leave.
- Remote karts are interpolated (a ~100 ms buffer) with light extrapolation.
- Versioned compact message format, covered by unit tests.
- **Host authority**: race start, bots, item boxes and final results.

### 15.3 Disconnects
- Detected when the DataChannel closes or no messages arrive for ~5 s. A friend whose race is still loading is waited for up to 20 s, unless their browser no longer answers at all (their page is gone, not just busy).
- If the guest drops, the host continues and the guest's kart is removed.
- If the host drops, the guest takes over the bots from their last known states and continues.
- Either way, a "Friend disconnected" banner is shown and the missing player is marked DNF. There is no reconnect in v1.

## 16. Deployment & configuration

- A GitHub Action runs on every push to `main`: install, test, build, encrypt, deploy to Pages.
- URL: `https://dawidqb.github.io/webrtc-kart/` (Vite `base: '/webrtc-kart/'`).
- Repo secrets:
  - `SITE_PASSWORD`: the access password (never in the repo).
  - `VITE_SUPABASE_URL`: `https://xarzjxhibrumporkmdqd.supabase.co` (base URL, without `/rest/v1/`).
  - `VITE_SUPABASE_ANON_KEY`: the project's **publishable** key (`sb_publishable_…`). The secret/service-role key must never be used.
- Repo setting: Pages, source "GitHub Actions".
- Local dev: values in `.env.local` (git-ignored). The dev server skips encryption.

## 17. Testing

- **Vitest**: kart physics (acceleration, drift tiers, wall response), checkpoint/lap counting and placement ordering, item logic, network message encoding/decoding, and the round trip of the encryption step.
- **Dev MP mode**: two browser tabs on one machine connected through real signaling.
- Final manual test with a friend over the internet.

## 18. Acceptance criteria (v1)

1. The deployed URL shows only the unlock page. The game assets are not readable without the correct password, and the password does not appear anywhere in the repo or its git history.
2. Race vs AI on every track, with power-ups on and off, at all 3 difficulties, can be finished with correct places and times.
3. Two people on different networks can connect via room code/link and complete a 3-lap race with 2 bots. Rematch and track change work.
4. A disconnect mid-race follows §15.3.
5. Time Trial saves best times and shows a ghost.
6. All 5 languages can be selected with SVG flags, Polish is the default, and the choice persists.
7. Music and SFX play, with working separate volume controls.
8. Runs at 60 fps on a typical laptop in current Chrome, Firefox and Safari.

## 19. Later

- **Kielce High-Res from street-level photographs**: get a free Mapillary access token and use its pictures (CC BY-SA 4.0) for Słoneczne Wzgórze first, where most blocks are still coloured by guess, then for the rest of the lap. The token is a network secret of the development environment, never a part of the repo or the game. Other sources and what stands in their way: `scripts/kielce-hd/README.md`, "Not used yet".
