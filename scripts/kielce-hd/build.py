"""Make the pack of Kielce High-Res from what fetch.py has downloaded.

Usage: python build.py <folder of the downloads> <packs/kielce-hd> [materials|sky|pictures|leaves …]
"""

import math
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

from sources import FRONTS, MATERIALS, SHOPS, WALLS

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])


def linear(a):
    a = np.asarray(a, np.float32) / 255
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def srgb(a):
    a = np.clip(a, 0, 1)
    a = np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
    return Image.fromarray((a * 255 + 0.5).astype(np.uint8))


def jpeg(im, name, quality=90):
    # (Full colour resolution: normals and roughness are not colours.)
    im.save(OUT / f"{name}.jpg", quality=quality, subsampling=0, optimize=True)


# --- materials ------------------------------------------------------------------------------------


def material(item):
    """<name>.jpg: colour, a little of the shade in the joints included; <name>_n.jpg: the normal's
    x and y in red and green, the roughness in blue."""
    name, m = item
    px = 2048 if m.get("road") else 1024
    size = (px, px)

    def load(kind, mode="RGB"):
        return Image.open(SRC / "materials" / f"{m['from']}_{kind}.jpg").convert(mode).resize(size, Image.LANCZOS)

    col = linear(load("col"))
    shade = (np.asarray(load("ao", "L"), np.float32)[..., None] / 255) ** 0.65
    mean = col.mean((0, 1))
    if m.get("tint"):
        # The wall's own colour comes from the game: only how it varies is kept, hue less than tone.
        ratio = col / mean
        grey = ratio.mean(2, keepdims=True)
        col = (grey + (ratio - grey) * 0.6) * linear(np.array([m["tint"] * 255] * 3))
    elif name in ("setts", "fans"):
        # Kielce's setts are grey granite, hardly brown at all.
        grey = (col * [0.3, 0.6, 0.1]).sum(2, keepdims=True)
        col = (grey + (col - grey) * 0.35) * [1.0, 1.0, 1.02] * (0.235 / grey.mean())
    elif name == "paving":
        grey = (col * [0.3, 0.6, 0.1]).sum(2, keepdims=True)
        col = (grey + (col - grey) * 0.5) * (0.36 / grey.mean())
    elif name in ("asphalt", "old"):
        grey = (col * [0.3, 0.6, 0.1]).sum(2, keepdims=True)
        col = (grey + (col - grey) * 0.25) * ((0.085 if name == "asphalt" else 0.135) / grey.mean())
    jpeg(srgb(col * shade), name, 88)
    n = np.asarray(load("nor"))
    r = np.asarray(load("rough", "L"))
    jpeg(Image.fromarray(np.dstack([n[..., 0], n[..., 1], r])), f"{name}_n", 86)
    return f"{name}: {m['from']}"


# --- windows, doors and shops, straightened ---------------------------------------------------------

# Corners in % of the photograph: top left, top right, bottom right, bottom left. Then the panes in
# the straightened picture, in % as well: left, top, right, bottom. The order is that of `PICTURES`
# in src/tracks/kielce-hd/materials.ts, where the rooms of the shops follow.
_FOUR = [(5, 3, 46, 23), (54, 3, 93, 23), (5, 33, 41, 97), (57, 33, 94, 97)]
WINDOWS = {
    "lace": ("sienkiewicza44c", [(7.63, 23.65), (21.98, 23.1), (22.9, 59.5), (7.5, 60.05)], _FOUR),
    "plants": ("sienkiewicza44c", [(76.2, 20.55), (90.5, 19.3), (93.0, 55.7), (77.8, 56.7)], _FOUR),
    "blind": (
        "sienkiewicza52",
        [(8.5, 4.85), (19.7, 4.15), (18.5, 17.15), (7.05, 17.85)],
        [(12, 9, 45, 26), (63, 8, 96, 26), (12, 32, 45, 97), (62, 31, 96, 97)],
    ),
    "brown": (
        "sienkiewicza52",
        [(69.85, 61.25), (85.7, 61.05), (86.45, 81.8), (70.4, 81.95)],
        [(6, 2, 49, 24), (54, 2, 97, 24), (7, 34, 48, 97), (54, 34, 97, 97)],
    ),
    "bars": (
        "artystow",
        [(52.97, 13.47), (58.3, 13.72), (59.4, 19.43), (53.4, 19.43)],
        [(4, 7, 41, 39), (53, 6, 90, 39), (4, 42, 41, 71), (52, 42, 88, 71), (4, 74, 41, 100), (52, 74, 87, 100)],
    ),
    "dark": (
        "sienkiewicza6",
        [(53.3, 37.55), (58.0, 38.1), (58.4, 53.1), (53.6, 52.85)],
        [(10, 5, 88, 19), (10, 30, 86, 94)],
    ),
    "dark2": (
        "sienkiewicza6",
        [(64.1, 39.1), (67.9, 39.8), (68.5, 54.1), (64.45, 53.85)],
        [(2, 8, 88, 20), (2, 33, 88, 95)],
    ),
    "archBrown": (
        "sienkiewicza52",
        [(69.4, 26.5), (83.6, 26.0), (84.2, 42.6), (69.6, 43.5)],
        [(8, 8, 92, 24), (7, 34, 45, 100), (56, 32, 94, 100)],
    ),
    "archWhite": (
        "artystow",
        [(53.1, 26.7), (60.95, 26.8), (61.95, 37.8), (53.6, 37.8)],
        [(3, 4, 43, 23), (50, 4, 92, 24), (5, 33, 39, 97), (55, 32, 89, 97)],
    ),
    "balcony": (
        "sienkiewicza44a",
        [(32.5, 69.8), (59.3, 69.8), (60.3, 97.5), (32.6, 97.5)],
        [(4, 2, 48, 26), (54, 2, 96, 26), (4, 36, 42, 100), (55, 36, 91, 100)],
    ),
    "glassDoor": (
        "sienkiewicza19",
        [(48.57, 71.05), (57.5, 71.05), (57.66, 89.15), (48.77, 89.15)],
        [(2, 0, 74, 25), (10, 34, 72, 93), (80, 0, 95, 90)],
    ),
    "shopCurtain": (
        "sienkiewicza44b",
        [(27.75, 61.95), (33.6, 61.95), (33.25, 74.35), (27.05, 74.35)],
        [(9, 0, 100, 26), (5, 34, 100, 100)],
    ),
    "shopSport": (
        "sportowe",
        [(15.96, 48.2), (27.8, 49.3), (27.8, 62.4), (15.75, 63.1)],
        [(0, 3, 93, 17), (0, 22, 93, 97)],
    ),
}
PICTURE = 512


def straighten(photo, corners, size):
    """The picture of a flat thing seen at an angle, as if from straight in front."""
    im = Image.open(SRC / "photos" / f"{photo}.jpg").convert("RGB")
    w, h = im.size
    rows, rhs = [], []
    W, H = size
    for (u, v), (x, y) in zip([(0, 0), (W, 0), (W, H), (0, H)], corners):
        x, y = x / 100 * w, y / 100 * h
        rows += [[u, v, 1, 0, 0, 0, -x * u, -x * v], [0, 0, 0, u, v, 1, -y * u, -y * v]]
        rhs += [x, y]
    k = np.linalg.solve(np.array(rows, float), np.array(rhs, float))
    return im.transform(size, Image.PERSPECTIVE, tuple(k), Image.BICUBIC)


def windows():
    made = {}
    for name, (photo, corners, panes) in WINDOWS.items():
        im = straighten(photo, corners, (PICTURE, PICTURE * 2)).resize((PICTURE, PICTURE), Image.LANCZOS)
        if name == "shopSport":
            # A poster with somebody's telephone number.
            box = (0, int(PICTURE * 0.3), int(PICTURE * 0.55), int(PICTURE * 0.6))
            im.paste(im.crop(box).resize((24, 14), Image.BOX).resize((box[2], box[3] - box[1])), box)
        # Glass is half transparent (never fully: the browser would forget its colour).
        mask = Image.new("L", im.size, 255)
        d = ImageDraw.Draw(mask)
        for pane in panes:
            d.rectangle([v / 100 * PICTURE for v in pane], fill=128)
        im.putalpha(mask.filter(ImageFilter.GaussianBlur(1)))
        made[name] = im
    return made


STEPS = {}


def step(f):
    STEPS[f.__name__] = f
    return f


@step
def materials():
    with ProcessPoolExecutor() as pool:
        print(*pool.map(material, MATERIALS.items()), sep="\n")


# --- the sky ----------------------------------------------------------------------------------------


def rgbe(path):
    """A Radiance picture as floats."""
    b = path.read_bytes()
    i = b.index(b"\n\n") + 2
    j = b.index(b"\n", i)
    h, w = int(b[i:j].split()[1]), int(b[i:j].split()[3])
    a = np.frombuffer(b, np.uint8)
    k = j + 1
    o = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        k += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(a[k])
                k += 1
                if n > 128:
                    o[y, x : x + n - 128, c] = a[k]
                    k += 1
                    x += n - 128
                else:
                    o[y, x : x + n, c] = a[k : k + n]
                    k += n
                    x += n
    return (o[..., :3] * np.ldexp(1.0, o[..., 3].astype(int) - 136)[..., None]).astype(np.float32)


# Where the sun is in the picture, and where the game has it (src/tracks/kielce-hd.ts), both as a
# fraction of the way round. Three.js puts +x in the middle and turns towards +z.
SUN_IN_PICTURE = 215.9 / 360
SUN_IN_GAME = 0.5 + math.atan2(48.2, -64.4) / (2 * math.pi)
SKY_RANGE = 6.0


@step
def sky():
    """sky.jpg: the upper half, radiance over SKY_RANGE with a gamma of 2.2, where 1 is the mean
    light of the sky. sky_env.bin: 256 × 128 RGBE for reflections and skylight, without the sun
    itself and with streets below."""
    a = rgbe(SRC / "sky.hdr")
    h, w = a.shape[:2]
    a = np.roll(a, round((SUN_IN_GAME - SUN_IN_PICTURE) * w), axis=1)
    up = a[: h // 2]
    el = (0.5 - (np.arange(h // 2) + 0.5) / h) * math.pi
    weight = (np.sin(el) * np.cos(el))[:, None, None]
    calm = np.minimum(up, np.percentile(up.mean(2), 99.5))
    mean = float((calm * weight).sum() / (weight.sum() * w * 3))
    up, calm = up / mean, calm / mean
    im = Image.fromarray((np.clip(up / SKY_RANGE, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8))
    im.save(OUT / "sky.jpg", quality=93, subsampling=0, optimize=True)

    small = calm.reshape(64, h // 128, 256, w // 256, 3).mean((1, 3))
    env = np.zeros((128, 256, 3), np.float32)
    env[:64] = small
    # The town: fronts and trees up to some 15 degrees, sunlit streets below.
    rise = np.degrees((0.5 - (np.arange(64) + 0.5) / 128) * math.pi)
    k = np.clip(1 - (rise - 6) / 12, 0, 1)[:, None, None] * 0.75
    env[:64] = env[:64] * (1 - k) + np.array([0.62, 0.58, 0.5]) * k
    env[64:] = np.array([0.6, 0.57, 0.52])
    top = env.max(2)
    e = np.ceil(np.log2(np.maximum(top, 1e-6)))
    out = np.dstack([env / np.exp2(e)[..., None] * 255, e + 128])
    (OUT / "sky_env.bin").write_bytes((out + 0.5).astype(np.uint8).tobytes())


# --- shops ------------------------------------------------------------------------------------------


def view(pano, az, fov, px):
    """What a camera would see in a panorama: az degrees from its left edge, `fov` wide."""
    h, w = pano.shape[:2]
    t = math.tan(math.radians(fov / 2))
    y, x = np.mgrid[0:px, 0:px]
    x = ((x + 0.5) / px * 2 - 1) * t
    y = ((y + 0.5) / px * 2 - 1) * t + 0.08
    u = (az / 360 + np.arctan2(x, 1) / (2 * math.pi)) % 1 * w - 0.5
    v = (0.5 + np.arctan2(y, np.hypot(1, x)) / math.pi) * h - 0.5
    x0, y0 = np.floor(u).astype(int), np.floor(v).astype(int)
    fx, fy = (u - x0)[..., None], (v - y0)[..., None]
    at = lambda i, j: pano[np.clip(y0 + j, 0, h - 1), (x0 + i) % w]
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy


@step
def pictures():
    """pictures.webp: the windows, then the rooms behind shop windows, one under the other."""
    pictures = list(windows().values())
    for name, views in SHOPS.items():
        pano = rgbe(SRC / "shops" / f"{name}.hdr")
        for az, fov in views:
            v = view(pano, az, fov, PICTURE)
            # (By day a room is darker than the street, but these are lit.)
            v = v / np.percentile(v.mean(2), 60) * 0.2
            grey = v.mean(2, keepdims=True)
            v = grey + (v - grey) * 0.85
            pictures.append(srgb(v / (1 + v * 0.35)).convert("RGBA"))
    o = Image.new("RGBA", (PICTURE, PICTURE * len(pictures)))
    for i, im in enumerate(pictures):
        o.paste(im, (0, i * PICTURE))
    o.save(OUT / "pictures.webp", quality=88, method=6, exact=True)
    print(len(pictures), "pictures")


# --- house fronts -----------------------------------------------------------------------------------

FRONT = 1024


@step
def fronts():
    """<name>.jpg: whole house fronts, straightened, with lamp posts and flags taken away."""
    for name, (photo, corners, patches) in FRONTS.items():
        whole = lambda p, c: straighten(p, c, (FRONT * 2, FRONT * 2)).resize((FRONT, FRONT), Image.LANCZOS)
        im = whole(photo, corners)
        for (l, t, r, b), (x, y), flip, *other in patches:
            box = [round(v * FRONT / 100) for v in (x, y, x + r - l, y + b - t)]
            bit = (whole(*other[:2]) if other else im).crop(box)
            if other[2:]:
                # The two were taken in different light: bring the rest to that of this piece, by the wall
                # along its upper edge.
                strip = im.crop((0, box[1], box[2], box[1] + FRONT // 50))
                to, of = [np.median(linear(np.asarray(i, np.float32)), axis=(0, 1)) for i in (bit.crop((0, 0, *strip.size)), strip)]
                im = srgb(np.minimum(linear(np.asarray(im, np.float32)) * to / of, 1))
            if flip:
                bit = ImageOps.mirror(bit)
            # (Soft edges, so that no seam shows.)
            mask = Image.new("L", bit.size, 0)
            ImageDraw.Draw(mask).rectangle((5, 5, bit.width - 6, bit.height - 6), fill=255)
            im.paste(bit, (round(l * FRONT / 100), round(t * FRONT / 100)), mask.filter(ImageFilter.GaussianBlur(2.5)))
        # Taken in sun and in shade, with trees' shadows on them: the game has light of its own, so
        # take most of the photograph's away, and bring all to the brightness of a painted wall.
        a = linear(np.asarray(im, np.float32))
        cells = 16
        q = FRONT // cells
        bright = np.empty((cells, cells, 3), np.float32)
        for i in range(cells):
            for j in range(cells):
                near = a[max(0, (i - 2) * q) : (i + 3) * q : 4, max(0, (j - 2) * q) : (j + 3) * q : 4]
                bright[i, j] = np.percentile(near.reshape(-1, 3), 78, axis=0)
        gain = (np.median(bright, axis=(0, 1)) / np.maximum(bright, 0.02)) ** 0.7
        if name in WALLS:
            gain = np.array(WALLS[name], np.float32) * np.median(bright) / np.maximum(bright, 0.02)
        a *= np.dstack([Image.fromarray(gain[..., k]).resize(im.size, Image.BICUBIC) for k in range(3)])
        if name in WALLS:
            blue = np.clip((a[..., 2:] - a[..., :1]) / np.maximum(a[..., 2:], 0.02) * 5, 0, 0.85)
            blue[FRONT * 2 // 3 :] = 0
            a += (a.mean(2, keepdims=True) * WALLS[name] - a) * blue
        a *= 0.5 / np.percentile((a * [0.3, 0.6, 0.1]).sum(2), 70)
        srgb(np.minimum(a, 1 - 0.1 * np.exp(-a))).save(OUT / f"{name}.jpg", quality=86, optimize=True)


# --- leaves -----------------------------------------------------------------------------------------

# Where single leaves, twigs and blades are in Poly Haven's pictures (of 480 × 480).
HEART = [(15, 148, 150, 310), (152, 55, 245, 168), (228, 290, 360, 450), (220, 182, 285, 272), (22, 322, 118, 435)]
OVAL = [(25, 35, 92, 100), (105, 35, 162, 82), (130, 65, 215, 118), (15, 98, 85, 190), (85, 110, 158, 190), (172, 108, 240, 182)]
FIR = [(90, 20, 205, 152), (315, 20, 452, 180), (150, 190, 308, 375), (305, 215, 458, 402)]
BLADES = [(15, 10, 75, 465), (172, 108, 200, 350), (320, 80, 400, 430), (438, 10, 470, 478), (215, 20, 295, 370)]
PLANTS = [(170, 10, 228, 152), (255, 15, 320, 112), (135, 192, 220, 262), (255, 172, 345, 262), (370, 152, 450, 262), (10, 325, 82, 475), (110, 300, 186, 475), (200, 328, 296, 475), (325, 318, 416, 475)]


def cut(name, boxes, thin=0):
    alpha = Image.open(SRC / "leaves" / f"{name}_alpha.png").convert("L")
    im = Image.open(SRC / "leaves" / f"{name}_col.jpg").convert("RGB").resize(alpha.size)
    if thin:
        alpha = alpha.filter(ImageFilter.MinFilter(thin)).filter(ImageFilter.MaxFilter(thin))
    im.putalpha(alpha)
    k = alpha.width / 480
    return [alone(im.crop(tuple(round(v * k) for v in b))) for b in boxes]


def alone(im):
    """Without the bits of its neighbours: only what hangs together with the middle."""
    a = np.asarray(im.getchannel("A")) > 100
    h, w = a.shape
    seen = np.zeros_like(a)
    ys, xs = np.nonzero(a)
    k = np.argmin((ys - h / 2) ** 2 + (xs - w / 2) ** 2)
    seen[ys[k], xs[k]] = True
    while True:
        m = seen.copy()
        for axis in (0, 1):
            for by in (-1, 1):
                r = np.roll(seen, by, axis)
                r[(0 if by == 1 else -1,) if axis == 0 else (slice(None), 0 if by == 1 else -1)] = False
                m |= r
        m &= a
        if (m == seen).all():
            break
        seen = m
    m = Image.fromarray((seen * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
    im.putalpha(Image.fromarray(np.minimum(np.asarray(im.getchannel("A")), np.asarray(m))))
    return im


def toned(leaf, rnd, light, hue):
    """The same leaf a little lighter or darker, and towards `hue`."""
    a = np.asarray(leaf, np.float32).copy()
    lin = linear(a[..., :3])
    grey = (lin * [0.3, 0.6, 0.1]).sum(2, keepdims=True)
    lin = grey / max(1e-3, float(grey[a[..., 3] > 128].mean())) * linear(np.array(hue)) * light * rnd.uniform(0.85, 1.15)
    out = np.asarray(srgb(lin)).astype(np.uint8)
    return Image.fromarray(np.dstack([out, a[..., 3].astype(np.uint8)]), "RGBA")


def place(o, leaf, x, y, length, turn, squeeze=1.0):
    """`leaf` with its base at (x, y), its tip `length` px away; turn 0 points up, clockwise."""
    k = length / leaf.height
    w, h = max(2, round(leaf.width * k * squeeze)), max(2, round(length))
    t = Image.new("RGBA", (2 * h + w, 2 * h + w))
    t.alpha_composite(leaf.resize((w, h), Image.LANCZOS), (t.width // 2 - w // 2, t.height // 2 - h))
    t = t.rotate(-turn, Image.BICUBIC)
    o.alpha_composite(t, (max(0, round(x - t.width / 2)), max(0, round(y - t.height / 2)))) if (
        x - t.width / 2 >= 0 and y - t.height / 2 >= 0
    ) else o.alpha_composite(
        t.crop((max(0, round(t.width / 2 - x)), max(0, round(t.height / 2 - y)), t.width, t.height)),
        (max(0, round(x - t.width / 2)), max(0, round(y - t.height / 2))),
    )


def spray(leaves, seed, size, hue, twigs=26, squeeze=1.0, twig=(78, 62, 48)):
    """A loose bunch of twigs at the edge of a crown, 1024 × 1024."""
    rnd = random.Random(seed)
    S = 1024
    o = Image.new("RGBA", (S, S))
    # (A few tones of each leaf, small already: there are some thousand to be placed.)
    ready = []
    for light in (0.4, 0.78, 1.22):
        some = [toned(leaf, rnd, light, hue) for leaf in leaves for _ in range(4)]
        k = [size * 1.3 / leaf.height for leaf in some]
        ready.append([l.resize((max(3, round(l.width * f)), max(3, round(l.height * f))), Image.LANCZOS) for l, f in zip(some, k)])
    # Not a rosette: twigs start anywhere, and most but not all of them point outwards.
    lean = rnd.uniform(0, 6.28)
    for layer in range(3):
        for k in range(twigs):
            q, r = rnd.uniform(0, 2 * math.pi), S * (0.17, 0.215, 0.25)[layer] * rnd.random() ** 0.6
            r *= 1 + 0.22 * math.cos(q - lean) + 0.18 * math.cos(3 * q + lean)
            x0, y0 = S / 2 + math.sin(q) * r, S / 2 - math.cos(q) * r
            a = q + rnd.gauss(0, 0.9)
            long = S * rnd.uniform(0.1, 0.2)
            bend = rnd.uniform(-0.8, 0.8)
            n = max(4, round(long / size * 2.6))
            points = []
            for i in range(n + 1):
                f = i / n
                t = a + bend * f
                points.append((x0 + math.sin(t) * long * f, y0 - math.cos(t) * long * f, t))
            d = ImageDraw.Draw(o)
            d.line([p[:2] for p in points], fill=twig + (255,), width=4 - layer)
            for i, (x, y, t) in enumerate(points[1:]):
                for side in (-1, 1) if i < n - 2 else (0,):
                    turn = math.degrees(t) + side * rnd.uniform(28, 85)
                    place(o, rnd.choice(ready[layer]), x, y, size * rnd.uniform(0.7, 1.25), turn, squeeze)
    return o


def branch(twigs, seed, hue):
    """A branch of a spruce, from its foot at the bottom to its tip at the top."""
    rnd = random.Random(seed)
    S = 1024
    o = Image.new("RGBA", (S, S))
    for layer in range(2):
        for i in range(13):
            f = i / 13
            y = S * (0.97 - f * 0.72)
            if layer:
                ImageDraw.Draw(o).line((S / 2, y, S / 2, y - S * 0.06), fill=(70, 54, 40, 255), width=10 - i // 2)
            long = S * (0.4 - 0.2 * f) * rnd.uniform(0.85, 1.1)
            for side in (-1, 1):
                t = toned(rnd.choice(twigs), rnd, (0.55, 1.05)[layer], hue)
                place(o, t, S / 2, y, long, side * rnd.uniform(42, 64))
    place(o, toned(twigs[1], rnd, 1.1, hue), S / 2, S * 0.34, S * 0.32, 0)
    return o


def tuft(blades, plants, seed):
    """Grass as it stands, 1024 wide and 512 high."""
    rnd = random.Random(seed)
    o = Image.new("RGBA", (1024, 512))
    for k in range(150):
        f = k / 150
        hue = rnd.choice([(96, 122, 52), (112, 136, 60), (84, 112, 46), (150, 150, 84)])
        what = rnd.choice(blades) if rnd.random() < 0.62 else rnd.choice(plants)
        long = rnd.uniform(0.45, 0.92) * 512 if what in blades else rnd.uniform(0.25, 0.5) * 512
        x = rnd.uniform(90, 934)
        lean = (x - 512) / 512 * 16 + rnd.uniform(-14, 14)
        place(o, toned(what, rnd, 0.6 + 0.55 * f, hue), x, 520, long, lean, 1.5 if what in blades else 1)
    d = ImageDraw.Draw(o)
    for k in range(7):
        x, y = rnd.uniform(140, 880), rnd.uniform(120, 260)
        r = rnd.uniform(7, 10)
        d.line((x, y, x + rnd.uniform(-20, 20), 512), fill=(96, 122, 60, 255), width=3)
        petals = rnd.choice([(244, 242, 234), (236, 202, 62), (244, 242, 234), (178, 136, 196)])
        for i in range(9):
            a = i / 9 * 2 * math.pi
            cx, cy = x + math.cos(a) * r, y + math.sin(a) * r * 0.7
            d.ellipse((cx - r * 0.5, cy - r * 0.35, cx + r * 0.5, cy + r * 0.35), fill=petals + (255,))
        d.ellipse((x - r * 0.45, y - r * 0.35, x + r * 0.45, y + r * 0.35), fill=(222, 176, 40, 255))
    return o


def bleed(im):
    """Colour under the transparent parts, or their edges would go dark from afar."""
    a = np.asarray(im, np.float32)
    colour, weight = a[..., :3] * a[..., 3:] / 255, a[..., 3:] / 255
    full, sure = colour.copy(), weight.copy()
    k = 2
    while k < min(im.size):
        size = (im.width // k, im.height // k)
        lo = lambda v: np.asarray(
            Image.fromarray(v).resize(size, Image.BOX).resize(im.size, Image.BILINEAR), np.float32
        )
        w = lo(weight[..., 0])[..., None]
        c = np.dstack([lo(colour[..., i]) for i in range(3)])
        full += c * (1 - np.minimum(1, sure)) * 1.0
        sure += w * (1 - np.minimum(1, sure))
        k *= 2
    rgb = np.clip(full / np.maximum(sure, 1e-4), 0, 255)
    return Image.fromarray(np.dstack([rgb, a[..., 3:]]).astype(np.uint8), "RGBA")


@step
def leaves():
    """leaves.webp: 4 × 2 pictures of 512 px (the last two are one of grass)."""
    heart, oval = cut("shrub_03", HEART, 7), cut("searsia_lucida", OVAL)
    fir = cut("fir_tree_01", FIR)
    blades, plants = cut("grass_medium_02", BLADES, 3), cut("grass_bermuda_01", PLANTS)
    with ProcessPoolExecutor() as pool:
        jobs = [
            pool.submit(spray, heart, 1, 62, (98, 118, 62)),  # limes
            pool.submit(spray, oval, 2, 58, (88, 108, 58)),  # ashes, elms, fruit trees
            pool.submit(spray, oval, 3, 64, (78, 99, 53), 26, 1.2),  # the big trees of the parks
            pool.submit(spray, heart, 4, 46, (116, 132, 76), 34, 0.8, (120, 104, 92)),  # birches
            pool.submit(spray, oval, 5, 84, (126, 142, 98), 34, 0.42),  # willows by the river
            pool.submit(branch, fir, 6, (62, 84, 48)),  # spruces
        ]
        pictures = [j.result() for j in jobs]
    o = Image.new("RGBA", (2048, 1024))
    for i, p in enumerate(pictures):
        o.paste(bleed(p.resize((512, 512), Image.LANCZOS)), ((i % 4) * 512, (i // 4) * 512))
    o.paste(bleed(tuft(blades, plants, 7)), (1024, 512))
    o.save(OUT / "leaves.webp", quality=90, method=6, exact=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[3:] or STEPS:
        STEPS[name]()
