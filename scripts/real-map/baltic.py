"""The map behind the Baltic track: the shore, the houses and the trees of Sopot round its pier.

Usage: baltic.py sopot <sources dir> <out.json>   (after fetch_map.py sopot <sources dir>)
"""

import json
import sys

import numpy as np
import shapely

from geo import TOWN, load, polygons

folder, out = sys.argv[2] + "/geo", sys.argv[3]
W, N, E, S = TOWN.SHOWN
shown = shapely.box(W, N, E, S)
r1 = lambda v: round(float(v), 1)

# --- the shore: the sea's edge from north to south, without the pier ---
ocean = shapely.union_all([r["g"] for r in load(folder, "water") if r["class"] == "ocean"])
strip = shapely.box(-3500, TOWN.COAST[0], 6000, TOWN.COAST[1])
edges = shapely.line_merge(ocean.boundary.intersection(strip))
shore = max(getattr(edges, "geoms", [edges]), key=lambda g: g.length)
shore = np.array(shore.simplify(2.5).coords)
if shore[0][1] > shore[-1][1]:
    shore = shore[::-1]

# --- the houses ---
houses = []
square = shapely.Point(85, 20).buffer(78)  # the colonnade round it is modelled by hand
for r in load(folder, "building"):
    g = r["g"]
    c = g.centroid
    if not shown.contains(c) or g.area < 45 or r["name"] in TOWN.LANDMARKS:
        continue
    if (r["level"] or 0) > 0:  # the glazed passage over Parkowa Street, modelled by hand
        continue
    if any(g.contains(shapely.Point(p)) for p in [(0, 45), (142, 226)]):  # spa house, church
        continue
    if square.contains(c) or c.distance(shapely.Point(95, 115)) < 35 and g.area > 1000:
        continue
    for p in polygons(g):
        p = shapely.Polygon(p.exterior).simplify(1.2)
        if p.is_empty or p.area < 45:
            continue
        ring = shapely.geometry.polygon.orient(p, 1).exterior.coords[:-1]
        h = r["height"] or (r["num_floors"] or 0) * 3.3 or (4 if p.area < 90 else 7 + min(6, p.area / 90))
        houses.append([r1(h), *[r1(v) for q in ring for v in q]])

# --- the trees ---
trees = []
rnd = np.random.default_rng(5445)
for r in load(folder, "land"):
    g = r["g"]
    if r["class"] == "tree" and shown.contains(g):
        trees.append([r1(g.x), r1(g.y)])
    elif r["class"] in ("wood", "forest") and g.intersects(shown):
        a = g.intersection(shown)
        x0, z0, x1, z1 = a.bounds
        for _ in range(int((x1 - x0) * (z1 - z0) / 90)):
            q = shapely.Point(rnd.uniform(x0, x1), rnd.uniform(z0, z1))
            if a.contains(q):
                trees.append([r1(q.x), r1(q.y)])
parks = [r["g"].intersection(shown) for r in load(folder, "land_use") if r["class"] in ("park", "garden", "grass")]
parks += [r["g"].intersection(shown) for r in load(folder, "land") if r["class"] in ("grass", "grassland", "scrub")]
greens = [[r1(v) for q in p.simplify(1.5).exterior.coords[:-1] for v in q]
          for p in polygons(shapely.union_all(parks)) if p.area > 150]

# --- the head of the pier and the quays round the marina, without the long pier itself ---
pier = max((r["g"] for r in load(folder, "infrastructure") if r["name"] == "Molo w Sopocie"), key=lambda g: g.area)
quays = max(polygons(pier.intersection(shapely.box(441, -400, 900, 100)).simplify(0.8)), key=lambda p: p.area)
quays = [[r1(x), r1(z)] for x, z in quays.exterior.coords[:-1]]

data = {"quays": quays, "shore": [[r1(x), r1(z)] for x, z in shore], "houses": houses, "trees": trees, "greens": greens}
json.dump(data, open(out, "w"), separators=(",", ":"))
print({k: len(v) for k, v in data.items()}, "shore", shore[0], shore[-1])
