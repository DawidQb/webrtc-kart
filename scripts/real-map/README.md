# The maps behind the true-scale tracks

These scripts turn open map data into `src/tracks/<town>-real/data.json`, the one file the game
needs for a real town: the lap on the real streets, land and mountains, water, roads, rails,
buildings on their real footprints, and where the trees stand. The results are committed, so you
only need this to change a route or to refresh a map. For the others, say `kielce` or
`neukoelln` in place of `zywiec`:

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install numpy scipy shapely pyproj pillow pyarrow rasterio
python scripts/real-map/fetch_map.py zywiec sources
python scripts/real-map/fetch_heights.py zywiec sources
python scripts/real-map/fetch_satellite.py zywiec sources
python scripts/real-map/build.py zywiec sources src/tracks/zywiec-real/data.json
```

The Baltic track (the pier and beach of Sopot) needs the map only, and has a script of its own:

```sh
python scripts/real-map/fetch_map.py sopot sources
python scripts/real-map/baltic.py sopot sources src/tracks/baltic/data.json
```

- `towns/`: what is particular to a town: its origin, its lap, its hand-made buildings.
- `route.py`: the lap, from a list of places that the real streets connect.
- `geo.py`: reading the sources; the local frame (metres east and south of the town's origin).
- `build.py`: everything else, step by step.

## Sources and licences

| What                                   | Source                                                                                                                          | Licence                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Streets, buildings, water, land, rails | [Overture Maps](https://overturemaps.org) 2026-12-16.0, © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | ODbL 1.0                     |
| Heights                                | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS (SRTM, EU-DEM and others)                                  | see the page for attribution |
| Ground colours                         | [Copernicus Sentinel-2](https://registry.opendata.aws/sentinel-2-l2a-cogs/), Żywiec 9, Neukölln 13, Kielce 14 August 2026       | free, with attribution       |

The landmarks (`monuments.ts` and `landmarks.ts` of each town) are not from the map: they are
modelled by hand after photographs on Wikimedia Commons. No photograph is used in
the game, except on the track _Kielce High-Res_, which has [sources of its own](../kielce-hd/README.md).

- [Żywiec](https://commons.wikimedia.org/wiki/Category:%C5%BBywiec): those linked in #41, and more
  of the amphitheatre, ul. Grojec and Most Sporyski.
- [Kielce](https://commons.wikimedia.org/wiki/Category:Kielce), above all its
  [bus station](https://commons.wikimedia.org/wiki/Category:Bus_station_in_Kielce),
  [Sienkiewicza Street](https://commons.wikimedia.org/wiki/Category:Sienkiewicza_Street_in_Kielce),
  [Galeria Korona](<https://commons.wikimedia.org/wiki/Category:Korona_Kielce_(shopping_mall)>) and
  [Galeria Echo](https://commons.wikimedia.org/wiki/Category:Galeria_Echo).
- Neukölln: [Hermannplatz](<https://commons.wikimedia.org/wiki/Category:Hermannplatz_(Berlin-Neuk%C3%B6lln)>),
  [Sonnenallee](<https://commons.wikimedia.org/wiki/Category:Sonnenallee_(Berlin-Neuk%C3%B6lln)>) and
  [Reuterstraße](<https://commons.wikimedia.org/wiki/Category:Reuterstra%C3%9Fe_(Berlin-Neuk%C3%B6lln)>),
  above all [their crossing in October 2026](https://commons.wikimedia.org/wiki/File:2026-10-26-Sonnenallee-Reuterstr.jpg),
  [the town hall](https://commons.wikimedia.org/wiki/Category:Rathaus_Neuk%C3%B6lln),
  [Neukölln Arcaden](https://commons.wikimedia.org/wiki/Category:Neuk%C3%B6lln_Arcaden),
  [Richardplatz](<https://commons.wikimedia.org/wiki/Category:Richardplatz_(Berlin-Neuk%C3%B6lln)>) and
  [the Şehitlik mosque](https://commons.wikimedia.org/wiki/Category:%C5%9Eehitlik-Moschee).

- Sopot: [the pier](https://commons.wikimedia.org/wiki/Category:Sopot_pier) and
  [the lighthouse](https://commons.wikimedia.org/wiki/Category:Sopot_Lighthouse).

The Baltic track's figures: length of the pier, height of the Grand Hotel, and height and flash of
the lighthouse from Polish Wikipedia
([molo](https://pl.wikipedia.org/wiki/Molo_w_Sopocie),
[Grand Hotel](https://pl.wikipedia.org/wiki/Grand_Hotel_w_Sopocie),
[latarnia](https://pl.wikipedia.org/wiki/Latarnia_Morska_Sopot)); the storm surge of 1.44 m is the
record at Gdańsk (November 2004). The depth of the bay and the profile of the beach are simplified.

Because the `data.json` files are derived from OpenStreetMap, they are available under the
[ODbL](https://opendatacommons.org/licenses/odbl/1-0/) too. The game credits the sources under the
track's card (`TrackDef.credits`).
