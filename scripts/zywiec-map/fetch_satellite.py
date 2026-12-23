"""Fetch the satellite picture (Copernicus Sentinel-2, true colour) into <out dir>/sat/*.npz.

Usage: fetch_satellite.py <sources dir>
"""

import os
import sys

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import from_bounds

COGS = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/34/U/CA"
SCENE = "2026/8/S2C_34UCA_20260809_0_L2A"  # a cloudless summer day
OUT = sys.argv[1] + "/sat"
os.makedirs(OUT, exist_ok=True)

to_utm = Transformer.from_crs(4326, 32634, always_xy=True)
xs, ys = zip(*[to_utm.transform(lon, lat) for lon in (19.14, 19.27) for lat in (49.63, 49.735)])
box = (min(xs), min(ys), max(xs), max(ys))
with rasterio.open(f"/vsicurl/{COGS}/{SCENE}/TCI.tif") as r:
    a = r.read(window=from_bounds(*box, r.transform))
np.savez_compressed(f"{OUT}/20260809.npz", a=a, b=np.array(box))
print(a.shape)
