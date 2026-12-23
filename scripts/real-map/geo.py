"""Shared helpers: the local metric frame of the level and access to the downloaded sources.

Frame: x = metres east, z = metres south of the origin (the main square), y = metres above BASE.
"""
import importlib
import math
import sys

import numpy as np
import pyarrow.parquet as pq
import shapely

# Every script takes the town as its first argument: towns/<town>.py.
TOWN = importlib.import_module("towns." + sys.argv[1])
LAT0, LON0 = TOWN.ORIGIN
KX = math.cos(math.radians(LAT0)) * 111320.0
KY = 111200.0
BASE = TOWN.BASE  # metres above sea level at y = 0


def to_local(g):
    return shapely.transform(
        g, lambda a: np.column_stack([(a[:, 0] - LON0) * KX, -(a[:, 1] - LAT0) * KY])
    )


def to_lonlat(x, z):
    return LON0 + np.asarray(x) / KX, LAT0 - np.asarray(z) / KY


def load(folder, theme_type):
    out = []
    for r in pq.read_table(f"{folder}/{theme_type}.parquet").to_pylist():
        r["g"] = to_local(shapely.from_wkb(r["geometry"]))
        r["name"] = (r.get("names") or {}).get("primary")
        out.append(r)
    return out


def flags(r):
    return [
        v
        for key in ("road_flags", "rail_flags")
        for f in (r.get(key) or [])
        for v in (f["values"] or [])
    ]


class Dem:
    """Elevation (m above sea level) from stitched Terrarium tiles, sampled bilinearly."""

    def __init__(self, path):
        f = np.load(path)
        self.h, self.z = f["h"], int(f["z"])
        self.x0, self.y0 = int(f["x0"]), int(f["y0"])

    def at_lonlat(self, lon, lat):
        n = 2**self.z
        px = ((np.asarray(lon) + 180) / 360 * n - self.x0) * 256 - 0.5
        lat = np.radians(lat)
        py = ((1 - np.arcsinh(np.tan(lat)) / math.pi) / 2 * n - self.y0) * 256 - 0.5
        px = np.clip(px, 0, self.h.shape[1] - 1.001)
        py = np.clip(py, 0, self.h.shape[0] - 1.001)
        i, j = np.floor(py).astype(int), np.floor(px).astype(int)
        v, u = py - i, px - j
        h = self.h
        return (h[i, j] * (1 - u) + h[i, j + 1] * u) * (1 - v) + (
            h[i + 1, j] * (1 - u) + h[i + 1, j + 1] * u
        ) * v

    def at(self, x, z):
        return self.at_lonlat(*to_lonlat(x, z))


def polygons(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and not p.is_empty]


def lines(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "LineString"]
