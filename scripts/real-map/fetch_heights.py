"""Fetch elevation tiles (Terrain Tiles on AWS) into <out dir>/dem/{near,far}.npz.

Usage: fetch_heights.py <town> <sources dir>
"""

import io
import math
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

from geo import TOWN

TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"
OUT = sys.argv[2] + "/dem"
os.makedirs(OUT, exist_ok=True)


def tile(lat, lon, z):
    n = 2**z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def stitch(z, west, south, east, north, name):
    x0, y0 = tile(north, west, z)
    x1, y1 = tile(south, east, z)
    h = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)

    def grab(at):
        x, y = at
        png = urllib.request.urlopen(f"{TILES}/{z}/{x}/{y}.png", timeout=30).read()
        a = np.asarray(Image.open(io.BytesIO(png)).convert("RGB")).astype(np.float32)
        j, i = (x - x0) * 256, (y - y0) * 256
        h[i : i + 256, j : j + 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

    with ThreadPoolExecutor(16) as pool:
        list(pool.map(grab, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]))
    np.savez_compressed(f"{OUT}/{name}.npz", h=h, z=z, x0=x0, y0=y0)
    print(name, h.shape, h.min(), h.max())


stitch(14, *TOWN.NEAR_BOX, "near")
stitch(11, *TOWN.FAR_BOX, "far")
