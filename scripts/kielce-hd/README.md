# The pictures of Kielce High-Res

The track _Kielce High-Res_ drives the lap of the true-scale Kielce
([its map](../real-map/README.md)), with a turn round Plac Artystów to meet Kiełek the boar
(`src/tracks/kielce-hd/lap.ts`), and with photographed materials, sky, leaves, windows and house
fronts. They lie in `packs/kielce-hd/`, which the build turns into one file, `kielce-hd.pack`
(about 33 MB). The game downloads it when somebody picks the track, not before, and the browser
keeps it. On the protected site it is encrypted like the game.

The pictures are committed, so you only need this to change them:

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install numpy pillow
python scripts/kielce-hd/fetch.py sources
python scripts/kielce-hd/build.py sources packs/kielce-hd          # or only some steps:
python scripts/kielce-hd/build.py sources packs/kielce-hd fronts leaves
```

- `sources.py`: what is fetched, and where the house fronts are in the photographs.
- `fetch.py`: the downloads.
- `build.py`: `materials` (colour, relief and roughness of each surface), `sky` (the dome, and the
  light that comes from it), `pictures` (windows, and the rooms behind the shops), `fronts` and
  `leaves` (sprays of leaves for the trees, put together from single twigs).

House fronts are straightened to the front's corners, evenly lit, and freed of what stands before
them (lamp posts, flags, people) by copying the neighbouring bay. No person and no number plate is
left in them.

What stands out of these fronts is modelled by hand in `src/tracks/kielce-hd/carved-rynek.ts` and
`carved-sienkiewicza.ts`: which mouldings, columns, balconies, brackets and so on, and where they
are in the picture (in % of it). `carver.ts` and `mouldings.ts` make them, and give each the colours
the photograph has there. What stood before a wall, or is a body of its own now, such as the bars of a
balcony, is covered by a clean piece of the same wall (`patches`); the depths are estimated. The
griffins, the year and the crest of the bank are carved after their brightness in the picture:

```sh
python scripts/kielce-hd/reliefs.py packs/kielce-hd > src/tracks/kielce-hd/reliefs.ts
npx prettier --write src/tracks/kielce-hd/reliefs.ts
```

## Sources and licences

Materials, sky, leaves and shop rooms are from [Poly Haven](https://polyhaven.com), all
[CC0](https://creativecommons.org/publicdomain/zero/1.0/): [kloofendal_38d_partly_cloudy_puresky](https://polyhaven.com/a/kloofendal_38d_partly_cloudy_puresky), [white_stucco_02](https://polyhaven.com/a/white_stucco_02), [plastered_wall](https://polyhaven.com/a/plastered_wall), [clay_roof_tiles_03](https://polyhaven.com/a/clay_roof_tiles_03), [grey_roof_tiles_02](https://polyhaven.com/a/grey_roof_tiles_02), [box_profile_metal_sheet](https://polyhaven.com/a/box_profile_metal_sheet), [bitumen](https://polyhaven.com/a/bitumen), [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008), [red_brick_03](https://polyhaven.com/a/red_brick_03), [white_sandstone_blocks_02](https://polyhaven.com/a/white_sandstone_blocks_02), [weathered_planks](https://polyhaven.com/a/weathered_planks), [bark_brown_02](https://polyhaven.com/a/bark_brown_02), [gravel_stones](https://polyhaven.com/a/gravel_stones), [leafy_grass](https://polyhaven.com/a/leafy_grass), [cobblestone_pavement](https://polyhaven.com/a/cobblestone_pavement), [floor_pattern_02](https://polyhaven.com/a/floor_pattern_02), [concrete_pavement_02](https://polyhaven.com/a/concrete_pavement_02), [asphalt_pit_lane](https://polyhaven.com/a/asphalt_pit_lane), [asphalt_06](https://polyhaven.com/a/asphalt_06), [witsand_woolshop](https://polyhaven.com/a/witsand_woolshop), [decor_shop](https://polyhaven.com/a/decor_shop), [phone_shop](https://polyhaven.com/a/phone_shop), [comfy_cafe](https://polyhaven.com/a/comfy_cafe), [warm_restaurant](https://polyhaven.com/a/warm_restaurant), [warm_bar](https://polyhaven.com/a/warm_bar), [gear_store](https://polyhaven.com/a/gear_store), [shrub_03](https://polyhaven.com/a/shrub_03), [searsia_lucida](https://polyhaven.com/a/searsia_lucida), [fir_tree_01](https://polyhaven.com/a/fir_tree_01), [grass_medium_02](https://polyhaven.com/a/grass_medium_02), [grass_bermuda_01](https://polyhaven.com/a/grass_bermuda_01).

The photographs of Kielce are from Wikimedia Commons:

| Photograph                                                                                                                                            | Author                                  | Licence                                                                      | What is taken from it              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------- |
| [Dom na ul. Sienkiewicza 44 (1)](https://commons.wikimedia.org/wiki/File:Dom_na_ul._Sienkiewicza_44_%281%29_%28jw14%29.JPG)                           | Justynaw14                              | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | a balcony window                   |
| [Dom na ul. Sienkiewicza 44 (2)](https://commons.wikimedia.org/wiki/File:Dom_na_ul._Sienkiewicza_44_%282%29_%28jw14%29.JPG)                           | Justynaw14                              | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | the front of no. 44, a shop window |
| [Dom na ul. Sienkiewicza 44 (3)](https://commons.wikimedia.org/wiki/File:Dom_na_ul._Sienkiewicza_44_%283%29_%28jw14%29.JPG)                           | Justynaw14                              | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | two windows                        |
| [Dom na ul. Sienkiewicza 52 (1)](https://commons.wikimedia.org/wiki/File:Dom_na_ul._Sienkiewicza_52_%281%29_%28jw14%29.JPG)                           | Justynaw14                              | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | three windows                      |
| [Zabudowa ul. Sienkiewicza (1) (jw16)](https://commons.wikimedia.org/wiki/File:Zabudowa_ul._Sienkiewicza_%281%29_%28jw16%29.JPG)                      | Justynaw14                              | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | two windows                        |
| [Zabudowa ul. Sienkiewicza (12)](https://commons.wikimedia.org/wiki/File:Zabudowa_ul._Sienkiewicza_%2812%29_%28jw14%29.JPG)                           | Justynaw14                              | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | a shop window                      |
| [Kamienica ul. Sienkiewicza nr 6 Kielce](https://commons.wikimedia.org/wiki/File:Kamienica_ul._Sienkiewicza_nr_6_Kielce.jpg)                          | Robert Niedźwiedzki                     | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)                    | two windows                        |
| [Kielce - Sienkiewicza 19](https://commons.wikimedia.org/wiki/File:Kielce_-_Sienkiewicza_19_-_15.10.2026_15-04-51.jpg)                                | Radosław Drożdżewski (User:Zwiadowca21) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | a glass door                       |
| [Kielce Rynek 3 dom 03](https://commons.wikimedia.org/wiki/File:Kielce_Rynek_3_dom_03.jpg)                                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Rynek 3 dom 05](https://commons.wikimedia.org/wiki/File:Kielce_Rynek_3_dom_05.jpg)                                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Rynek 5 dom 04](https://commons.wikimedia.org/wiki/File:Kielce_Rynek_5_dom_04.jpg)                                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Rynek 10 dom 01](https://commons.wikimedia.org/wiki/File:Kielce_Rynek_10_dom_01.jpg)                                                          | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Rynek 11 dom 01](https://commons.wikimedia.org/wiki/File:Kielce_Rynek_11_dom_01.jpg)                                                          | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Rynek 14 dom 02](https://commons.wikimedia.org/wiki/File:Kielce_Rynek_14_dom_02.jpg)                                                          | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Rynek 15 dom 01](https://commons.wikimedia.org/wiki/File:Kielce_Rynek_15_dom_01.jpg)                                                          | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Kamienica Saskich 01](https://commons.wikimedia.org/wiki/File:Kielce_Kamienica_Saskich_01.jpg)                                                | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Kamienica Sołtyków 01](https://commons.wikimedia.org/wiki/File:Kielce_Kamienica_So%C5%82tyk%C3%B3w_01.jpg)                                    | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Hotel Bristol 02](https://commons.wikimedia.org/wiki/File:Kielce_Hotel_Bristol_02.jpg)                                                        | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the whole front                    |
| [Kielce Sienkiewicza 15 dom 08](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_15_dom_08.jpg)                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the front of no. 15                |
| [Kielce Sienkiewicza 15 dom 04](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_15_dom_04.jpg)                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | its corner with Duża               |
| [Kielce Sienkiewicza 15 dom 02](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_15_dom_02.jpg)                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the shop under that corner         |
| [Kielce Sienkiewicza 30 dom 07](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_30_dom_07.jpg)                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the front of no. 30                |
| [Kielce Budynek Teatru im. Stefana Żeromskiego 04](https://commons.wikimedia.org/wiki/File:Kielce_Budynek_Teatru_im._Stefana_%C5%BBeromskiego_04.jpg) | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the middle of the theatre          |
| [Kielce Budynek Teatru im. Stefana Żeromskiego 02](https://commons.wikimedia.org/wiki/File:Kielce_Budynek_Teatru_im._Stefana_%C5%BBeromskiego_02.jpg) | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the wings of the theatre           |
| [Kielce Sienkiewicza 36 dom 01](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_36_dom_01.jpg)                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the front of no. 36                |
| [Kielce Sienkiewicza 36 dom 04](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_36_dom_04.jpg)                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | its side in Leśna                  |
| [Kielce Sienkiewicza 38 dom 01](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_38_dom_01.jpg)                                            | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the front of no. 38                |
| [PL Kielce Sienkiewicza 38 dom](https://commons.wikimedia.org/wiki/File:PL_Kielce_Sienkiewicza_38_dom.jpg)                                            | Nutaj                                   | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | its ground floor                   |
| [Kielce Sienkiewicza 40 dom z oficyną 01](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_40_dom_z_oficyn%C4%85_01.jpg)                   | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the front of no. 40                |
| [PL Kielce Sienkiewicza 40 dom](https://commons.wikimedia.org/wiki/File:PL_Kielce_Sienkiewicza_40_dom.jpg)                                            | Nutaj                                   | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | a balcony, its ground floor        |
| [Kielce Hotel Versal 05](https://commons.wikimedia.org/wiki/File:Kielce_Hotel_Versal_05.jpg)                                                          | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the front of no. 31                |
| [Kielce Sienkiewicza 47 Bank 07](https://commons.wikimedia.org/wiki/File:Kielce_Sienkiewicza_47_Bank_07.jpg)                                          | Zala                                    | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)              | the front of no. 47                |
| [Bank,ul.Sienkiewicza 47 - Asirek 132](https://commons.wikimedia.org/wiki/File:Bank%2Cul.Sienkiewicza_47_-_Asirek_132.jpg)                            | Asirekas                                | [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en) | its ground floor                   |

The blocks of flats on **Słoneczne Wzgórze** (`src/tracks/kielce-hd/flats.ts`) are built, not
photographed. Their colours, the pairs of loggias, the bands under the roofs and the lift houses
follow three photographs of the estate's skyline, whose cameras were matched to the map; no part of
these pictures is in the game:
[Na horyzoncie osiedle Słoneczne Wzgórze](https://commons.wikimedia.org/wiki/File:Na_horyzoncie_osiedle_S%C5%82oneczne_Wzg%C3%B3rze_-_panoramio.jpg),
[Widok na Osiedle Słoneczne Wzgórze](https://commons.wikimedia.org/wiki/File:Widok_na_Osiedle_S%C5%82oneczne_Wzg%C3%B3rze_-_panoramio.jpg) and
[Widok na osiedle Słoneczne Wzgórze z ulicy Napękowskiej](https://commons.wikimedia.org/wiki/File:Widok_na_osiedle_S%C5%82oneczne_Wzg%C3%B3rze_z_ulicy_Nap%C4%99kowskiej_-_panoramio.jpg),
all by ceresina (2010 and 2011),
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Blocks that they don't show get
colours of the same kind.

More things are built after photographs, none of which is in the game:

- the **church of Saint Hedwig** on the estate (`church.ts`), and the straw and pink block behind it:
  [JKRUK 20190308 KOSCIOŁ SW JADWIGI KIELCE](https://commons.wikimedia.org/wiki/File:JKRUK_20190308_KOSCIO%C5%81_SW_JADWIGI_KIELCE_DSCN3938a.jpg)
  by Jarosław Kruk, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/);
- the **students' hostels of the Politechnika**, their colours and those of two blocks behind them
  (`flats.ts`): [360 Politechnika Świętokrzyska 4](https://commons.wikimedia.org/wiki/File:360_Politechnika_%C5%9Awi%C4%99tokrzyska_4.jpg)
  by Awoobis (2023), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), a panorama whose
  directions agree with the map to a fifth of a degree;
- the **sunken plaza of Galeria Korona** with its lower and its middle entrance (`korona.ts`):
  [20130421 Kielce Galeria Korona 3164](https://commons.wikimedia.org/wiki/File:20130421_Kielce_Galeria_Korona_3164.jpg) by Jakub Hałun,
  [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), and
  [Galeria Korona](https://commons.wikimedia.org/wiki/File:Galeria_Korona.jpg) by Jakub T. Jankiewicz,
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The steps
  on its northern side, the way under the bridge and the lower doors follow a photograph on
  [Kieleckie Inwestycje](https://inwestycje.kielce.pl/galeria-korona-kielce/), their lines
  OpenStreetMap. How deep the plaza lies is guessed;
- the **copper domes** on the corners of Hotel Versal and of Sienkiewicza 19 (`domes.ts`):
  [642698 Kielce hotel Versal](https://commons.wikimedia.org/wiki/File:642698_Kielce_hotel_Versal.JPG) by Dawid Galus,
  [CC BY-SA 3.0 pl](https://creativecommons.org/licenses/by-sa/3.0/pl/deed.en),
  [Kielce Hotel Versal 03](https://commons.wikimedia.org/wiki/File:Kielce_Hotel_Versal_03.jpg) by Zala,
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and the photograph of no. 19 in the table;
- the **lamps** of Sienkiewicza and the Rynek (`lamps.ts`): photographs of the street by Radosław
  Drożdżewski and Zala, among them those in the table;
- the **pyramid** at the corner of Warszawska and aleja Tysiąclecia (`gate.ts`), which is the gate of
  the Politechnika: [its page](https://inwestycje.kielce.pl/politechnika-swietokrzyska-wejscie-glowne-na-teren-kampusu/)
  on Kieleckie Inwestycje. The **main building** behind it (`campus.ts`) is missing from the map's
  data; its outlines were read off OpenStreetMap's tiles, and the heights of its outer wings and its
  plain halls are guessed;
- **ulica Orzeszkowej** round the bend by school no. 39: the colours and heights of its blocks
  (`flats.ts`), the school's gym, the hut and the yellow railings (`school.ts`), after three
  photographs of [2009](https://inwestycje.kielce.pl/mzd-kielce-2009-orzeszkowej/) whose cameras were
  matched to the map, and the **college** (Wszechnica Świętokrzyska) with its fence, after those of
  [2006](https://inwestycje.kielce.pl/wszechnica-swietokrzyska-rozbudowa/). Some of it may have been
  painted anew since. Heights of a few more blocks follow from the numbers of their flats;
- the **floor of Plac Artystów** (`slabs.ts`): slabs, squares of granite with their lamps, setts and
  gutter are drawn by the game, measured in two photographs of 2014 and, for the blocks the colour of
  sand, one of 2006, on [the square's page](https://inwestycje.kielce.pl/um-kielce-plac-artystow/).
  The gutter lies five metres further west than in reality, where the race leaves room for it.
- what **stands on Plac Artystów** (`artists.ts`): the sandstone pillars with their posters, the
  steps, the beds between sloping walls and the cascade are built after the same page, the beds,
  steps and basin where [OpenStreetMap](https://www.openstreetmap.org/copyright) has them. Moved or
  guessed: the pillars stand some metres further west, before the block; the steps are three metres
  further west and five high, as much as one way of the race lies above the other; the posters are
  drawn, not copied; the wall at the inner bend is made up, to hold the pavement;
- the **block on its west side** (`artists-block.ts`): off-white with cream bands since its last
  painting, after a photograph on
  [the PTTK's page](https://swietokrzyskie.szlaki.pttk.pl/en/121-swietokrzyskie-the-artists-square-in-kielce)
  and those above. Its back, and which balcony has flowers, are guessed.

The **crossings, traffic lights and signs** (`crossings.ts`) and what stands **beside the streets**
(`roadside-map.ts`: lamps, noise barriers, roofs of petrol stations and car washes, flowerbeds, the
fences near Galeria Echo) are where [Overture Maps](https://overturemaps.org) has them, whose data
here come from [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). Guessed: heights,
the colours of the barriers, which way the arms of the lamps point, and the pumps under the roofs.
The rows of shops in the **pavilions** (`relief.ts`) are made up, but for where they stand.

What stands on the **pavements** (`pavement-map.ts`, `pavement.ts`, `cafe.ts`): the bins, benches, stands
for bicycles, hydrants, parking meters, parcel lockers, stops and cafés are where Overture Maps has
them, too. Guessed: the scooters, the boxes for power and post, the covers and gullies in the road, the
flowerpots and the boards with menus. Guessed as well: what is on the **roofs** (`roofs.ts`), as there are
no pictures from above, and all **traces of use** (`wear.ts`, `materials.ts`, `street.ts`): streaks under
the sills, patches and oil on the roads, worn lawns, posters and graffiti, whose words are made up.

The pictures on [Kieleckie Inwestycje](https://inwestycje.kielce.pl/) are all rights reserved: they
served to look at, and must not be copied into the pack.

The **shop signs** (`src/tracks/kielce-hd/boards.ts`) are drawn by the game; the shops are made up.
Their ten fonts are the unchanged `latin` and `latin-ext` files of the
[Fontsource](https://fontsource.org) packages on npm, version 6: `@fontsource/abril-fatface`,
`bree-serif`, `kaushan-script`, `lobster`, `pacifico` and `righteous` in weight 400, `oswald` and
`poppins` in 600, `cinzel` and `playfair-display` in 700. All are under the
[SIL Open Font License 1.1](https://openfontlicense.org); the notices are in
`packs/kielce-hd/fonts.txt`.

## Not used yet

- **Mapillary** has photographs taken from the street, which would show the blocks of Słoneczne
  Wzgórze from the lap itself. Its API needs a free access token, kept as a network secret for
  `graph.mapillary.com` and never in the repository; the pictures are CC BY-SA 4.0. This is the best
  next step for the estate: colours of the blocks that are guessed now, balconies, doors, entrances.
- **Openverse** also searches Flickr and others, with a daily limit for those without an account.
- **Geoportal** has air photographs of all of Poland: roofs, paths and Korona's plaza, no fronts. Its
  servers dropped every connection from the cloud in December 2026; from a computer in Poland the
  same pictures may well load.
- **4D Kielce**, the city's oblique pictures and 3D model, reserves all rights: only with the city's
  written consent.
- **fotopolska.eu** has many old and new photographs of the estate, but lets no program in.
- **Panoramax** and **KartaView** had nothing along the lap in December 2026.

All of the pictures in the table above were cropped, straightened, relit and scaled down. What is made from a CC BY-SA
photograph stays under the same licence: these are `bank.jpg`, `bristol.jpg`, `lesna18.jpg`, `rynek*.jpg`,
`sienkiewicza*.jpg`, `teatr*.jpg`, `versal.jpg` and `pictures.webp` in `packs/kielce-hd/`.
