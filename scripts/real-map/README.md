# The map behind the true-scale Żywiec track

These scripts turn open map data into `src/tracks/zywiec-real/data.json`, the one file the game
needs: the lap on the real streets, land and mountains, water, roads, rails, 5,500 buildings on
their real footprints, and where the trees stand. The result is committed, so you only need this
to change the route or to refresh the map.

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install numpy scipy shapely pyproj pillow pyarrow rasterio
python scripts/zywiec-map/fetch_map.py sources
python scripts/zywiec-map/fetch_heights.py sources
python scripts/zywiec-map/fetch_satellite.py sources
python scripts/zywiec-map/build.py sources src/tracks/zywiec-real/data.json
```

- `route.py`: the lap, as a list of places that the real streets connect.
- `geo.py`: reading the sources; the local frame (metres east and south of the Rynek).
- `build.py`: everything else, step by step.

## Sources and licences

| What                                   | Source                                                                                                                          | Licence                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Streets, buildings, water, land, rails | [Overture Maps](https://overturemaps.org) 2026-12-16.0, © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors | ODbL 1.0                     |
| Heights                                | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS (SRTM, EU-DEM and others)                                  | see the page for attribution |
| Ground colours                         | [Copernicus Sentinel-2](https://registry.opendata.aws/sentinel-2-l2a-cogs/), 9 August 2026                                      | free, with attribution       |

The landmarks in `src/tracks/zywiec-real/` (`monuments.ts`, `landmarks.ts`) are not from the map:
they are modelled by hand after photographs on
[Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:%C5%BBywiec): those linked in #41,
and more of the amphitheatre, ul. Grojec and Most Sporyski. No photograph is used in the game.

Because `data.json` is derived from OpenStreetMap, it is available under the
[ODbL](https://opendatacommons.org/licenses/odbl/1-0/) too. The game credits the sources under the
track's card (`TrackDef.credits`).
