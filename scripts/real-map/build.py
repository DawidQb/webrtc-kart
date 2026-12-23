"""Builds a town's data.json from open map data. See README.md here.

Usage: build.py <town> <sources dir> <out.json>   (sources: geo/*.parquet, dem/*.npz, sat/*.npz)
"""
import base64
import io
import json
import math
import sys

import numpy as np
import shapely
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import gaussian_filter, gaussian_filter1d, percentile_filter
from shapely.ops import split

from geo import BASE, KX, KY, LAT0, LON0, TOWN, Dem, flags, lines, load, polygons, to_lonlat
from route import centre_line

SRC, OUT = sys.argv[2], sys.argv[3]
GEO = SRC + "/geo"
rng = np.random.default_rng(TOWN.SEED)
HALF, SHOULDER = 5.5, 2.2
WALL = HALF + SHOULDER

i16 = lambda a: base64.b64encode(np.round(np.asarray(a)).astype("<i2").tobytes()).decode()
u8 = lambda a: base64.b64encode(np.asarray(a).astype(np.uint8).tobytes()).decode()

near, far = Dem(SRC + "/dem/near.npz"), Dem(SRC + "/dem/far.npz")
if hasattr(TOWN, "STREET_LEVEL"):
    # A dense city: look for the ground between its blocks.
    window, share, blur = TOWN.STREET_LEVEL
    near.h = gaussian_filter(percentile_filter(near.h, share, window), blur)
else:
    near.h = gaussian_filter(near.h, TOWN.ROOFS)

# --- the lap ------------------------------------------------------------------------------
line = centre_line(GEO)
n = len(line)
ring = shapely.LinearRing(line)
corridor = ring.buffer(WALL)
idx = lambda x, z: int(np.argmin(np.hypot(line[:, 0] - x, line[:, 1] - z)))

waters = load(GEO, "water")


def water_level(x, z):
    """River level (m a.s.l.): linear along the valley axis."""
    k = np.array([p[:2] for p in TOWN.RIVER], float)
    lv = np.array([p[2] for p in TOWN.RIVER])
    best, out = math.inf, 0
    for i in range(len(k) - 1):
        d = k[i + 1] - k[i]
        t = np.clip(((x - k[i, 0]) * d[0] + (z - k[i, 1]) * d[1]) / (d @ d), 0, 1)
        q = k[i] + d * t
        e = math.hypot(x - q[0], z - q[1])
        if e < best:
            best, out = e, lv[i] + (lv[i + 1] - lv[i]) * t
    return TOWN.side_valley(x, z, out)


BRIDGES = {k: b["ends"] for k, b in TOWN.BRIDGES.items()}
y = near.at(line[:, 0], line[:, 1]).astype(float)
for (ax, az), (bx, bz) in BRIDGES.values():
    # The river bed under a bridge is not the road.
    i, j = sorted((idx(ax, az), idx(bx, bz)))
    y[i:j] = np.maximum(y[i:j], np.linspace(y[i], y[j], j - i))
y = gaussian_filter1d(y, TOWN.ROAD_SMOOTH, mode="wrap")
for x, z in TOWN.LEVEL_CROSSINGS:
    # The road meets the rails on the level.
    i = idx(x, z)
    w = np.clip(1.5 - np.abs(np.arange(n) - i) / 40, 0, 1)
    y += (near.at(np.array([x]), np.array([z]))[0] - y[i]) * w * w * (3 - 2 * w)
yb = y.copy()
bridge = {}
for name, (a, b) in BRIDGES.items():
    i, j = sorted((idx(*a), idx(*b)))
    mid = (i + j) // 2
    deck = max(water_level(*line[mid]) + TOWN.BRIDGES[name]["clear"], y[mid])
    k = np.arange(n)
    span = (j - i) / 2 + 34
    w = np.clip(1 - np.abs(k - mid) / span, 0, 1)
    w = np.minimum(1, w * span / 34)
    w = w * w * (3 - 2 * w)
    yb = yb * (1 - w) + (deck + TOWN.BRIDGES[name]["arch"] * w) * w
    bridge[name] = (i, j)
y = gaussian_filter1d(yb, 9, mode="wrap")
grade = np.abs(np.roll(y, -10) - np.roll(y, 10)) / 20
print("lap", n, "m; heights", y.min(), y.max(), "steepest", grade.max())

STEP = 11
keys = np.round(np.arange(0, n, n / round(n / STEP))).astype(int) % n
points = [[round(line[i, 0], 2), round(y[i] - BASE, 2), round(line[i, 1], 2)] for i in keys]

places = {k: round(idx(*p) / n, 5) for k, p in TOWN.PLACES.items()}
print(places)

# --- terrain ------------------------------------------------------------------------------
X0, Z0, X1, Z1, CELL = TOWN.CORE
gx, gz = np.arange(X0, X1 + 1, CELL), np.arange(Z0, Z1 + 1, CELL)
GX, GZ = np.meshgrid(gx, gz)
core = near.at(GX, GZ).astype(float)
OX0, OZ0, OSTEP, ON = TOWN.OUTER
ox, oz = np.arange(ON) * OSTEP + OX0, np.arange(ON) * OSTEP + OZ0
OX, OZ = np.meshgrid(ox, oz)
W_, S_, E_, N_ = TOWN.NEAR_LIMITS
# The fine model covers less than the outer square: fade to the coarse one beyond it.
lon, lat = to_lonlat(OX, OZ)
edge = np.minimum.reduce([lon - W_, E_ - lon, lat - S_, N_ - lat]) / 0.012
w = np.clip(edge, 0, 1)
outer = near.at(OX, OZ) * w + far.at(OX, OZ) * (1 - w)

area = shapely.box(OX0, OZ0, OX0 + OSTEP * ON, OZ0 + OSTEP * ON)
water = []  # (kind, polygon): r river, p pond, l lake
for r in waters:
    if not r["g"].intersects(area) or r["class"] in ("swimming_pool", "wastewater", "fountain"):
        continue
    for p in polygons(r["g"].intersection(area)):
        if p.area < 60 or any(q.intersection(p).area > 0.8 * p.area for _, q, _ in water):
            continue
        kind = "r" if r["subtype"] == "river" or r["class"] == "river" else "p"
        if p.area > 1e6:
            kind = "l"
        water.append((kind, p.simplify(0.8), r["name"]))
print("water", [(k, round(p.area), nm) for k, p, nm in water if p.area > 2000])
LAKE = TOWN.LAKE


def level_of(kind, p):
    if kind == "l":
        return lambda x, z: LAKE
    if kind == "r":
        return water_level
    c = p.centroid
    ys = near.at(*np.asarray(p.exterior.coords)[:, :2].T)
    lv = float(np.percentile(ys, 15)) - 0.8
    return lambda x, z, lv=lv: lv


def carve(grid, XX, ZZ, reach, depth):
    pts = shapely.points(XX.ravel(), ZZ.ravel())
    h = grid.ravel()
    for kind, p, _ in water:
        fn = level_of(kind, p)
        shapely.prepare(p)
        cand = np.where(shapely.dwithin(pts, p, reach))[0]
        if not len(cand):
            continue
        d_out = shapely.distance(pts[cand], p)
        d_in = shapely.distance(pts[cand], p.boundary)
        lv = np.array([fn(XX.ravel()[c], ZZ.ravel()[c]) for c in cand])
        inside = d_out == 0
        # A bank rising to the land, never below the water beside it.
        t = np.clip(d_out / reach, 0, 1)
        t = t * t * (3 - 2 * t)
        bank = (lv + 0.1) * (1 - t) + np.maximum(h[cand], lv + 0.9) * t
        bed = lv - 0.35 - np.minimum(depth, d_in * 0.25)
        h[cand] = np.where(inside, bed, bank)
    return h.reshape(grid.shape)


core = carve(core, GX, GZ, 24, 1.6)
outer = carve(outer, OX, OZ, 90, 4)

waterOut = []
for kind, p, _ in water:
    fn = level_of(kind, p)
    c = np.asarray(p.buffer(1.2 if kind != "l" else 8).simplify(0.6).exterior.coords)[:-1, :2]
    if len(c) > 2:
        waterOut.append({"k": kind, "p": i16(c * 10 / (1 if kind != "l" else 1)) if np.abs(c).max() < 3270 else None,
                         "y": i16([(fn(x, z) - BASE) * 50 for x, z in c]), "s": 1, "c": c})
for q in waterOut:
    c = q.pop("c")
    if q["p"] is None:
        q["s"] = 2
        q["p"] = i16(c * 5)

# --- surroundings: vector ground, painted on a canvas at run time --------------------------
paint_box = shapely.box(X0, Z0, X1, Z1)
shapely.prepare(ring)
drawn = lambda g, soft=False: g.distance(ring) < TOWN.PAINT[soft]


def rings(g, tol=TOWN.DETAIL[0]):
    out = []
    for p in polygons(g.intersection(paint_box)):
        c = np.asarray(p.simplify(tol).exterior.coords)[:-1, :2]
        if len(c) > 2 and p.area > TOWN.DETAIL[1] and drawn(p):
            out.append(i16(c * 10))
    return out


# Wide open fields: only the trees in the map stand there.
meadow = shapely.union_all([r["g"] for r in load(GEO, "land_use") if r["name"] in getattr(TOWN, "MEADOWS", ())])
ground = []  # [kind, ring]
for r in load(GEO, "land_use"):
    if not r["g"].intersects(paint_box):
        continue
    kind = {
        "park": "g", "garden": "g", "grass": "g", "recreation_ground": "g", "meadow": "m", "farmland": "f",
        "cemetery": "c", "pitch": "s", "track": "t", "playground": "y", "plaza": "z", "pedestrian": "z",
        "allotments": "g", "village_green": "g", "industrial": "i", "retail": "i", "commercial": "i",
        "railway": "b",
    }.get(r["class"])
    if r["name"] in getattr(TOWN, "MEADOWS", ()):
        kind = "m"
    elif kind == "g" and meadow.contains(r["g"].centroid):
        continue
    if kind:
        ground += [[kind, q] for q in rings(r["g"])]
infra = load(GEO, "infrastructure")
for r in infra:
    if r["class"] == "parking" and r["g"].intersects(paint_box):
        ground += [["a", q] for q in rings(r["g"])]
forest = []
for r in load(GEO, "land"):
    if r["class"] in ("forest", "wood", "scrub") and r["g"].intersects(area):
        forest += [(p, r["class"]) for p in polygons(r["g"].intersection(area))]
for p, cl in forest:
    if p.intersects(paint_box):
        ground += [["w", q] for q in rings(p, 1)]

WIDTH = {
    "primary": 8, "trunk": 9, "secondary": 7, "tertiary": 6.6, "residential": 5.2, "living_street": 6,
    "unclassified": 5, "service": 3.6, "pedestrian": 5, "footway": 2.0, "cycleway": 2.4, "path": 1.4,
    "track": 2.4, "steps": 2,
}
roads, rails, road_polys = [], [], []
segments = load(GEO, "segment")
for r in segments:
    if not r["g"].intersects(paint_box):
        continue
    fl = flags(r)
    for ln in lines(r["g"].intersection(paint_box)):
        c = np.asarray(ln.simplify(0.4).coords)[:, :2]
        if r["subtype"] == "rail":
            if getattr(TOWN, "UNDERGROUND", None) and ("is_tunnel" in fl or r["class"] in TOWN.UNDERGROUND):
                continue
            rails.append(i16(c * 10))
            road_polys.append(ln.buffer(3.2))
            continue
        w = WIDTH.get(r["class"])
        if not w or "is_tunnel" in fl or ln.length < 3:
            continue
        # Pavements that belong to the race road are part of it.
        if ln.length > 0 and ln.intersection(corridor).length / ln.length > 0.8:
            continue
        if not drawn(ln, w <= 3.6):
            continue
        soft = r["class"] in ("path", "track")
        roads.append([("d" if soft else "f" if w <= 2.4 else "r"), round(w * 10), i16(c * 10)])
        road_polys.append(ln.buffer(w / 2 + 0.6))
roads_u = shapely.union_all(road_polys)
print("ground", len(ground), "roads", len(roads), "rails", len(rails))

# --- satellite colour -----------------------------------------------------------------------
sat = np.load(SRC + f"/sat/{TOWN.SATELLITE_DAY}.npz")
sa, sb = sat["a"].astype(np.float32), sat["b"]
TO_UTM = Transformer.from_crs(4326, TOWN.UTM, always_xy=True)


def sat_at(x, z):
    e, nn = TO_UTM.transform(*to_lonlat(x, z))
    px = np.clip(((np.asarray(e) - sb[0]) / 10).astype(int), 0, sa.shape[2] - 1)
    py = np.clip(((sb[3] - np.asarray(nn)) / 10).astype(int), 0, sa.shape[1] - 1)
    return sa[:, py, px]


SATN = 400
sx = OX0 + (np.arange(SATN) + 0.5) * OSTEP * ON / SATN
sz = OZ0 + (np.arange(SATN) + 0.5) * OSTEP * ON / SATN
img = sat_at(*np.meshgrid(sx, sz)).transpose(1, 2, 0).astype(np.uint8)
buf = io.BytesIO()
Image.fromarray(img).save(buf, "JPEG", quality=72)
print("sat jpeg", len(buf.getvalue()))

# --- buildings ------------------------------------------------------------------------------
HAND = TOWN.HAND  # modelled by hand: their footprints are left out here
CENTRE = shapely.Polygon(TOWN.CENTRE)
OLD_ROAD = shapely.union_all([ln for r in segments for ln in lines(r["g"]) if r["subtype"] == "road" and r["class"] in ("tertiary", "residential", "living_street", "secondary", "primary", "pedestrian") and r["g"].intersects(CENTRE)])
types = {"house": 0, "tenement": 1, "block": 2, "industrial": 3, "retail": 4, "shed": 5, "church": 6, "public": 7}


def rect_of(p):
    q = p.minimum_rotated_rectangle
    c = np.asarray(q.exterior.coords)[:4, :2]
    a, b = c[1] - c[0], c[2] - c[1]
    la, lb = np.hypot(*a), np.hypot(*b)
    if la < lb:
        a, la, lb = b, lb, la
    return math.atan2(a[1], a[0]) % math.pi, la, lb, p.area / max(q.area, 1e-6)


def pieces(p, depth=4):
    """Cut an L/T/U-shaped footprint into nearly rectangular parts, each with its own roof."""
    p = p.simplify(0.35)
    if p.geom_type != "Polygon" or p.is_empty:
        return []
    fill = rect_of(p)[3]
    if fill > 0.86 or depth == 0 or p.area < 45:
        return [p]
    c = np.asarray(shapely.geometry.polygon.orient(p).exterior.coords)[:-1, :2]
    best, cut = fill, None
    m = len(c)
    for i in range(m):
        a, b, d = c[i - 1], c[i], c[(i + 1) % m]
        if (b - a)[0] * (d - b)[1] - (b - a)[1] * (d - b)[0] >= -1e-6:
            continue  # not a reflex corner
        for u in (b - a, b - d):
            u = u / (np.hypot(*u) or 1)
            ln = shapely.LineString([b - u * 0.02, b + u * 200])
            hit = ln.intersection(p)
            hit = min(lines(hit), key=lambda q: q.distance(shapely.Point(b)), default=None)
            if hit is None or hit.length < 1.5:
                continue
            hit = shapely.LineString([np.asarray(hit.coords)[0], np.asarray(hit.coords)[-1] + u * 0.02])
            ps = [q for q in split(p, hit).geoms if q.area > 0.5]
            if len(ps) < 2 or min(q.area for q in ps) < 9:
                continue
            f = sum(rect_of(q)[3] * q.area for q in ps) / p.area
            if f > best + 0.015:
                best, cut = f, ps
    if not cut:
        return [p]
    return [r for q in cut for r in pieces(q, depth - 1)]


bwide = shapely.box(*TOWN.BUILDINGS)
all_b = [r for r in load(GEO, "building") if r["g"].intersects(bwide)]
tree = shapely.STRtree([r["g"] for r in all_b])
track_line = shapely.LineString(line)
clip = ring.buffer(WALL + 0.5)
castle_gate = shapely.box(*TOWN.GATE) if TOWN.GATE else shapely.Point()
blob, landmarks, outlines, bpolys = [], {}, {}, []
STREETS = OLD_ROAD.union(track_line)
shapely.prepare(STREETS)


def front_of(p, me):
    """Direction of the wall that looks onto the street (free in front, and nearest to it)."""
    c = np.asarray(shapely.geometry.polygon.orient(p.simplify(0.8), 1).exterior.coords)[:, :2]
    best, out = 1e9, None
    for a, b in zip(c, c[1:]):
        d = b - a
        ln = np.hypot(*d)
        if ln < 4.5:
            continue
        mid = (a + b) / 2 + np.array([d[1], -d[0]]) / ln * 2.2
        pt = shapely.Point(mid)
        if any(k != me for k in tree.query(pt, predicate="intersects")):
            continue
        s = STREETS.distance(pt) - 0.12 * ln
        if s < best:
            best, out = s, math.atan2(d[1], d[0]) % math.pi
    return out


stats = {}
for bi, r in enumerate(all_b):
    g = r["g"]
    here = next((k for k, at in TOWN.HAND_AT.items() if g.contains(shapely.Point(at))), None)
    if here or (r["name"] in HAND and TOWN.by_hand(r["name"], g)):
        ang, la, lb, f = rect_of(polygons(g)[0])
        c = g.minimum_rotated_rectangle.centroid
        landmarks[here or r["name"]] = [round(v, 2) for v in (c.x, c.y, ang, la, lb)]
        bpolys.append(g)
        if (here or r["name"]) in TOWN.OUTLINES:
            c = np.asarray(polygons(g)[0].simplify(0.15).exterior.coords)[:-1, :2]
            outlines[here or r["name"]] = i16(c * 10)
        continue
    dist = g.distance(track_line)
    if dist > TOWN.REACH:
        continue
    for p in polygons(g):
        full = p.area
        if full < TOWN.smallest(dist):
            continue
        gate = p.intersects(castle_gate)
        if p.intersects(clip) and not gate:
            q = polygons(p.difference(clip))
            q = [k for k in q if k.area > max(12, 0.12 * full)]
            if not q:
                continue
            p = max(q, key=lambda k: k.area)
        ang, la, lb, fill = rect_of(p)
        cx, cz = p.centroid.x, p.centroid.y
        cl, fl = r["class"], r["num_floors"]
        touching = sum(1 for k in tree.query(g, predicate="dwithin", distance=0.6) if k != bi)
        in_centre = CENTRE.contains(p.centroid)
        aspect = la / max(lb, 1)
        palace = r["name"] == TOWN.PALACE
        if palace:
            t, fl = "tenement", 2
        elif cl in ("church", "chapel", "cathedral") or (r["name"] or "").startswith("Kaplica"):
            t = "church"
        elif cl in ("industrial", "warehouse") or (full > 1500 and cl not in ("school", "apartments", "residential", "public", "hospital", "retail", "supermarket", "commercial", "office") and not in_centre):
            t = "industrial"
        elif cl in ("retail", "supermarket", "roof") or (cl == "commercial" and full > 500):
            t = "retail"
        elif cl in ("school", "public", "office", "hospital", "kindergarten", "fire_station", "train_station"):
            t = "public"
        elif cl == "apartments" or (cl in ("residential", None) and 380 < full < 1700 and aspect > 2.4 and lb < 18 and not (in_centre and touching)):
            t = "block"
        elif full < 42 or cl in ("garage", "garages", "outbuilding", "shed", "service", "transformer_tower", "farm_auxiliary"):
            t = "shed"
        elif in_centre and (touching or full > 200):
            t = "tenement"
        elif full > 420:
            t = "public"
        else:
            t = "house"
        t = TOWN.kind(r, t, full, cx, cz)
        if t is None:
            continue
        if fl is None:
            u = rng.random()
            fl = {
                "house": 1 if (u < 0.45 or full < 70) else 2,
                "tenement": 2 if (u < 0.6 or full < 110) else 3,
                "block": 5, "industrial": 2, "retail": 1, "shed": 1, "church": 2,
                "public": 2 if full < 900 else 3,
            }[t]
        if t == "block" and fl < 3:
            fl = 5 if full > 450 else 4
        if t == "tenement":
            fl = min(fl, getattr(TOWN, "TALLEST", 4))
        fl = TOWN.floors(r, t, cx, cz, la, lb, fl)
        # Roof: 0 flat, 1 gable, 2 hip.
        roof = {"house": 1 if rng.random() < 0.72 else 2, "tenement": 1, "block": 0, "industrial": 0, "retail": 0, "church": 1}.get(t, 0)
        if t == "shed":
            roof = 1 if rng.random() < 0.45 and full > 16 else 0
        if t == "public":
            roof = 2 if full < 700 and rng.random() < 0.6 else 0
        if r["roof_shape"] == "flat":
            roof = 0
        elif r["roof_shape"] in ("gabled", "gambrel"):
            roof = 1
        elif r["roof_shape"] == "hipped":
            roof = 2
        if t == "tenement":
            # Town houses in rows: the ridge runs along the street.
            front = front_of(p, bi)
            if front is not None:
                ang = front
        # Roofs seen from the satellite: reddish or grey (only where a roof fills a pixel).
        rgb = sat_at(cx, cz)
        red = float(rgb[0]) / max(1.0, float(rgb[1] + rgb[2]) / 2)
        light = float(rgb.mean())
        tone = 2 if palace else 1 if gate or red > 1.22 else 2 if light > 150 else 0
        look = 6 if palace else int(rng.integers(0, 32))
        stats[t] = stats.get(t, 0) + 1
        bpolys.append(p)
        castle = 16 if palace or gate else 0
        parts = pieces(p) if (roof and dist < 420) else [p.simplify(0.3 if dist < 300 else 0.9)]
        gates = []
        if gate:
            # Only the stretch of the wing over the road is open below.
            east = shapely.box(-149.3, 11.5, -130, 60)
            wing = polygons(p.intersection(east))[0].minimum_rotated_rectangle
            hit = np.asarray(wing.intersection(ring.buffer(WALL + 0.5)).exterior.coords)[:, 1]
            z0, z1 = hit.min() - 0.3, hit.max() + 0.3
            band = lambda lo, hi: polygons(wing.intersection(shapely.box(-200, lo, -100, hi)))
            gates = band(z0, z1)
            cut_parts = band(0, z0) + band(z1, 90) + [r for q in polygons(p.difference(east)) for r in pieces(q)]
            wing_dir = math.pi / 2
            parts = [q for q in cut_parts if q.area > 6] + gates
            print("gate", [round(q.area) for q in parts], len(gates))
        for q in parts:
            if q.geom_type != "Polygon" or q.is_empty:
                continue
            c = np.asarray(shapely.geometry.polygon.orient(q, 1).exterior.coords)[:-1, :2]
            if len(c) < 3 or len(c) > 90:
                continue
            a = ang
            if len(parts) > 1:
                a, qa, qb, _ = rect_of(q)
                if qa < qb * 1.15:
                    a = ang
                if t == "tenement" and not castle and q.distance(OLD_ROAD) < p.distance(OLD_ROAD) + 2:
                    a = ang  # the front follows its street, whatever its depth
                if gate and q.centroid.x > -150:
                    a = wing_dir
            blob.append((types[t], int(min(fl, 15)), roof, int(round(a / math.pi * 250)) % 250, look, tone + (4 if any(q is g for g in gates) else 0) + (8 if len(parts) > 1 else 0) + castle, min(255, int(dist / 5)), c))
print("buildings", stats, "parts", len(blob))
print("landmarks", landmarks)
meta = np.array([[b[0] | (b[1] << 4), b[2] | (b[5] << 2), b[3], b[4], b[6], len(b[7])] for b in blob], np.uint8)
verts = np.concatenate([b[7] for b in blob]) * 10

# --- trees ----------------------------------------------------------------------------------
# kinds: 0 broadleaf, 1 conifer, 2 riverside (willow/alder), 3 old park tree, 4 lime (avenue), 5 birch
b_union = shapely.union_all([shapely.make_valid(p) for p in bpolys if p.distance(track_line) < 900])
nogo = shapely.union_all([b_union.buffer(2.2), roads_u, ring.buffer(WALL + 2.0)] + [p.buffer(1) for _, p, _ in water])
shapely.prepare(nogo)
opened = shapely.union_all([shapely.Point(x, z).buffer(q) for x, z, q in TOWN.OPEN])
nogo = shapely.union_all([nogo, opened])
shapely.prepare(nogo)
soft_nogo = shapely.union_all([ring.buffer(WALL + 2.0)] + [p for _, p, _ in water])
shapely.prepare(soft_nogo)
trees = []


def put(x, z, kind, size, strict=True):
    if (nogo if strict else soft_nogo).contains(shapely.Point(x, z)):
        return False
    trees.append((x, z, kind, size))
    return True


# Avenues planted on both sides of the lap.
for i, kind in ((i, k) for a, b, step, k in TOWN.AVENUES for i in range(idx(*a), idx(*b), step)):
    d = line[(i + 3) % n] - line[i - 3]
    d /= np.hypot(*d)
    for sd in (-1, 1):
        o = (WALL + 1.9 + rng.random() * 0.5) * sd
        trees.append((line[i, 0] + d[1] * o, line[i, 1] - d[0] * o, kind, 1.0 + rng.random() * 0.25))
for r in load(GEO, "land"):
    if r["class"] == "tree" and r["g"].geom_type == "Point" and r["g"].intersects(area):
        x, z = r["g"].x, r["g"].y
        if track_line.distance(r["g"]) < TOWN.MAPPED[0] and not opened.contains(r["g"]):
            put(x, z, TOWN.MAPPED[1][int(abs(x * 7 + z * 3)) % len(TOWN.MAPPED[1])], 1.1, False)
    if r["class"] == "tree_row":
        for ln in lines(r["g"]):
            for s in np.arange(0, ln.length, 7):
                q = ln.interpolate(s)
                if q.within(area):
                    put(q.x, q.y, 0, 0.9 + rng.random() * 0.3, False)
park = shapely.union_all([p for r in load(GEO, "land_use") if r["class"] in ("park",) and any(r["g"].distance(shapely.Point(p)) < 10 for p in TOWN.PARKS) for p in polygons(r["g"])])
rivers = shapely.union_all([p for k, p, _ in water if k == "r"])
wood = shapely.STRtree([p for p, _ in forest])
xs = rng.uniform(TOWN.TREES[0], TOWN.TREES[2], TOWN.TREES[4])
zs = rng.uniform(TOWN.TREES[1], TOWN.TREES[3], TOWN.TREES[4])
pts = shapely.points(xs, zs)
dt = shapely.distance(pts, track_line)
rgbs = sat_at(xs, zs)
lum = rgbs.mean(0)
dark = (lum < 62) & (rgbs[1] >= rgbs[0] * 1.02)
hits = np.zeros(len(pts), bool)
hits[np.unique(wood.query(pts, predicate="intersects")[0])] = True
in_park = shapely.contains(park, pts)
bare = shapely.contains(meadow, pts)
near_river = shapely.dwithin(pts, rivers, 32)
hn = near.at(xs, zs)
taken = {}
for i in np.argsort(dt):
    d = dt[i]
    if d > TOWN.TREES[5]:
        break
    if bare[i]:
        continue
    # Spacing grows with the distance from the road: what you drive past is dense.
    gap = 5.2 if d < 90 else 7.5 if d < 260 else 12 if d < 600 else 19
    ok = hits[i] or (in_park[i] and (lum[i] < 80 or rng.random() < 0.3)) or (dark[i] and rng.random() < (0.5 if d < 300 else 0.8)) or (d < 160 and lum[i] < 88 and rng.random() < 0.05)
    if not ok or (in_park[i] and rng.random() < 0.55):
        continue
    if in_park[i]:
        gap = max(gap, 9.5)
    k = (int(xs[i] // gap), int(zs[i] // gap), gap)
    if k in taken:
        continue
    kind = 3 if in_park[i] else 2 if near_river[i] else 0
    if kind == 0:
        u = rng.random()
        # Conifers take over higher up.
        kind = 1 if u < (0.42 if hn[i] > TOWN.CONIFERS_ABOVE else getattr(TOWN, "CONIFERS", 0.16)) else 5 if u > 0.88 else 0
    if put(xs[i], zs[i], kind, 0.75 + rng.random() * 0.5):
        taken[k] = 1
trees.sort(key=lambda t: t[2])
print("trees", len(trees), np.bincount([t[2] for t in trees]))

# --- the horizon ----------------------------------------------------------------------------
CX, CZ, up = TOWN.EYE
eye = BASE + up
AZ = 720
radii_m = np.geomspace(2500, 46000, 34)
th = np.arange(AZ) / AZ * 2 * math.pi
pan = np.zeros((len(radii_m), AZ))
for i, rr in enumerate(radii_m):
    samples = [far.at(CX + np.cos(th) * q, CZ + np.sin(th) * q) for q in (rr * 0.985, rr, rr * 1.015)]
    h = np.max(samples, 0) if rr > 5000 else samples[1]
    h = h - (rr**2) / (2 * 6371000) * 0.87  # the Earth's curve, less refraction
    pan[i] = np.arctan2(h - eye, rr)
lons, lats = to_lonlat(CX + np.cos(th) * radii_m[-1], CZ + np.sin(th) * radii_m[-1])
print("horizon", np.degrees(pan.max()), "at", np.unravel_index(pan.argmax(), pan.shape))


def bearing(lat, lon, h):
    dx, dz = (lon - LON0) * KX - CX, -(lat - LAT0) * KY - CZ
    d = math.hypot(dx, dz)
    return [round(math.atan2(dz, dx), 4), round(math.atan2(h - eye - d * d / 14.6e6, d), 5), round(d)]


peaks = {k: bearing(*v) for k, v in TOWN.PEAKS.items()}
print(peaks)

data = {
    "lap": points,
    "places": places,
    "terrain": {
        "core": {"x": X0, "z": Z0, "step": CELL, "nx": len(gx), "nz": len(gz), "h": i16((core - BASE) * 50)},
        "outer": {"x": OX0, "z": OZ0, "step": OSTEP, "nx": ON, "nz": ON, "h": i16((outer - BASE) * 30)},
    },
    "water": waterOut,
    "ground": ground,
    "roads": roads,
    "rails": rails,
    "buildings": {"count": len(blob), "meta": u8(meta), "verts": i16(verts)},
    "landmarks": landmarks,
    **({"outlines": outlines} if outlines else {}),
    "trees": {"count": len(trees), "pos": i16(np.array([t[:2] for t in trees]) * 10), "kind": u8([t[2] for t in trees]), "size": u8([t[3] * 100 for t in trees])},
    "horizon": {"cx": CX, "cz": CZ, **({} if up == 16 else {"eye": up}), "az": AZ, "radii": [round(q) for q in radii_m], "angle": i16(pan * 60000), "peaks": peaks},
    "satellite": {"x": OX0, "z": OZ0, "size": OSTEP * ON, "jpeg": base64.b64encode(buf.getvalue()).decode()},
}
with open(OUT, "w") as f:
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
for k, v in data.items():
    print(k, len(json.dumps(v)) // 1024, "KB")
