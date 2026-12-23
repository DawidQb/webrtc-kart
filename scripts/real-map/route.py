"""The lap: real street centre lines between waypoints, smoothed for karts."""
import heapq
import math

import numpy as np
import shapely
from scipy.ndimage import gaussian_filter1d

from geo import TOWN, lines, load

def graph(folder):
    adj = {}
    box = shapely.box(*TOWN.STREETS)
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
    for kind, x, z in TOWN.WAY:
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
