"""The lap: real street centre lines between waypoints, smoothed for karts."""
import heapq
import math

import numpy as np
import shapely
from scipy.ndimage import gaussian_filter1d

from geo import flags, lines, load

# 'p' = go straight to the point, 's' = follow the streets to the point.
WAY = [
    # Rynek: up the west side, round the square, out by the south-east corner.
    ("p", -21, -62), ("p", -19, -78), ("p", -9, -91), ("p", 6, -92), ("p", 18, -82),
    ("p", 25, -62), ("p", 32, -40), ("p", 39, -22), ("p", 44, 4), ("p", 45, 26),
    ("p", 34, 42), ("p", 23, 54), ("p", 20, 68),
    # Komorowskich to the roundabout, Kopernika to the bridge.
    ("s", 38, 110), ("s", 348, 868), ("s", 452, 963),
    ("p", 468, 997), ("p", 492, 1000), ("s", 890, 1225),
    # Most Sporyski, Sporysz: Sporyska, Podgorska, Poprzeczna, Wspolna, Grojec.
    ("s", 800, 1340), ("s", 740, 1440), ("s", 741, 1610), ("s", 685, 1620), ("s", 590, 1490),
    ("s", 712, 1376), ("s", 395, 1420), ("s", 80, 1240), ("s", -24, 1120), ("s", -119, 1002),
    # Past the amphitheatre, over the footbridge, across the railway into the park.
    ("s", -173, 853), ("s", -103, 792), ("s", -128, 752), ("s", -104, 722),
    ("p", -78, 712), ("p", -40, 712), ("p", 0, 722), ("s", 88, 688),
    # Aleja Lipowa, the pond, the castle garden, the gate, Kosciuszki.
    ("s", 25, 290), ("s", 2, 241), ("s", -108, 200), ("p", -128, 190), ("p", -150, 172),
    ("s", -222, 122), ("s", -166, 35), ("s", -136, 31), ("p", -130, 20), ("p", -129, 0),
    ("p", -118, -13), ("p", -92, -12), ("s", -40, -19), ("p", -28, -24), ("p", -23, -40),
]


def graph(folder):
    adj = {}
    box = shapely.box(-700, -400, 1300, 1900)
    for r in load(folder, "segment"):
        if r["subtype"] != "road" or not r["g"].intersects(box):
            continue
        if r["class"] == "steps":
            continue
        # Prefer carriageways to pavements beside them.
        cost = {"footway": 1.6, "path": 1.4, "service": 1.3}.get(r["class"], 1.0)
        for ln in lines(r["g"]):
            c = [(round(x, 1), round(z, 1)) for x, z in np.asarray(ln.coords)[:, :2]]
            for a, b in zip(c, c[1:]):
                d = math.dist(a, b) * cost
                adj.setdefault(a, []).append((b, d))
                adj.setdefault(b, []).append((a, d))
    return adj


def path(adj, a, b):
    near = lambda p: min(adj, key=lambda n: math.dist(n, p))
    a, b = near(a), near(b)
    dist, prev, heap = {a: 0}, {}, [(0, a)]
    while heap:
        d, n = heapq.heappop(heap)
        if n == b:
            break
        if d > dist[n]:
            continue
        for m, w in adj[n]:
            if d + w < dist.get(m, math.inf):
                dist[m] = d + w
                prev[m] = n
                heapq.heappush(heap, (d + w, m))
    out = [b]
    while out[-1] != a:
        out.append(prev[out[-1]])
    return out[::-1]


def resample(p, step):
    p = np.asarray(p, float)
    q = np.vstack([p, p[:1]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
    t = np.linspace(0, s[-1], int(round(s[-1] / step)) + 1)[:-1]
    return np.column_stack([np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])])


def radii(p, k=4):
    a, b, c = np.roll(p, k, 0), p, np.roll(p, -k, 0)
    ab, bc, ca = (np.hypot(*(u - v).T) for u, v in ((a, b), (b, c), (c, a)))
    area2 = np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0])
    return ab * bc * ca / np.maximum(2 * area2, 1e-9)


def centre_line(folder, min_radius=13.0):
    """The closed centre line, one point per metre."""
    adj = graph(folder)
    pts = []
    for kind, x, z in WAY:
        if kind == "s" and pts:
            leg = path(adj, pts[-1], (x, z))
            pts += [q for q in leg if math.dist(q, pts[-1]) > 0.5]
        else:
            pts.append((x, z))
    p = resample(pts, 1.0)
    p = np.column_stack([gaussian_filter1d(p[:, i], 5, mode="wrap") for i in (0, 1)])
    # Round off whatever is still too tight, only where it is.
    for _ in range(400):
        p = resample(p, 1.0)
        bad = radii(p) < min_radius
        if not bad.any():
            break
        w = gaussian_filter1d(bad.astype(float), 5, mode="wrap")
        w = np.minimum(1, w * 3)[:, None]
        q = np.column_stack([gaussian_filter1d(p[:, i], 4, mode="wrap") for i in (0, 1)])
        p = p * (1 - w) + q * w
    return p
