"""Fetch the satellite picture (Copernicus Sentinel-2, true colour) into <out dir>/sat/*.npz.

Usage: fetch_satellite.py <town> <sources dir>
"""

import os
import sys

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import from_bounds

from geo import TOWN

COGS = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/" + TOWN.SATELLITE_TILE
OUT = sys.argv[2] + "/sat"
os.makedirs(OUT, exist_ok=True)

to_utm = Transformer.from_crs(4326, TOWN.UTM, always_xy=True)
W, S, E, N = TOWN.MAP_BOX
xs, ys = zip(*[to_utm.transform(lon, lat) for lon in (W, E) for lat in (S, N)])
box = (min(xs), min(ys), max(xs), max(ys))
with rasterio.open(f"/vsicurl/{COGS}/{TOWN.SATELLITE_SCENE}/TCI.tif") as r:
    a = r.read(window=from_bounds(*box, r.transform))
np.savez_compressed(f"{OUT}/{TOWN.SATELLITE_DAY}.npz", a=a, b=np.array(box))
print(a.shape)
