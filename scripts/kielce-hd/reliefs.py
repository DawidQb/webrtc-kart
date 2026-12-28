"""Carved ornaments that no rule describes: their heights, read off the photographs of the fronts.

    python scripts/kielce-hd/reliefs.py packs/kielce-hd > src/tracks/kielce-hd/reliefs.ts

Each is a net of points over a part of a picture. What belongs to the ornament is told by its colour
(gilding on a white wall, red stone before a plastered one), or, where all is of one colour, by the
light and shade on it; it is highest in the middle of its broadest parts.
"""

import sys

import numpy as np
from PIL import Image, ImageFilter

DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"


def soft(a, r):
    n = int(np.ceil(r * 3))
    k = np.exp(-0.5 * (np.arange(-n, n + 1) / r) ** 2)
    for axis in (0, 1):
        wide = np.pad(a, [(n, n) if i == axis else (0, 0) for i in (0, 1)], "edge")
        a = np.apply_along_axis(np.convolve, axis, wide, k / k.sum(), "valid")
    return a


def gilded(p):
    """Yellow on white."""
    return np.clip(((p[..., 0] + p[..., 1]) / 2 - p[..., 2] - 38) / 40, 0, 1)


def red(p):
    """Red sandstone before a white wall."""
    return np.clip(((p[..., 0] - p[..., 2]) / (p.mean(2) + 1) - 0.16) / 0.14, 0, 1)


# Name: picture, left, top, right, bottom (%), columns and rows, and what tells it from the wall.
RELIEFS = {
    "GRIFFINS": ("bank", 23.4, 24, 56.2, 34.6, 92, 30, gilded),
    "YEAR": ("bank", 74.4, 41, 81.4, 52, 26, 24, gilded),
    "CREST": ("bank", 79.4, 58.2, 96.4, 69, 60, 32, red),
}


def heights(pack, name, left, top, right, bottom, columns, rows, mask):
    im = Image.open(f"{pack}/{name}.jpg").convert("RGB")
    w = im.width / 100
    # (With a little of what is round it.)
    x0, y0 = max(0, int(left * w) - 24), max(0, int(top * w) - 24)
    im = im.crop((x0, y0, int(right * w) + 24, int(bottom * w) + 24))
    p = np.asarray(im.filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)
    there = mask(p)
    # High in the middle of what is broad, low at its edges; and lit parts stand out of dark ones.
    body = soft(there, 1.2) * 0.35 + soft(there, 4) * 0.35
    g = p.mean(2)
    detail = np.clip((soft(g, 1) - soft(g, 6)) / 60, -0.35, 0.35)
    h = np.where(there > 0.12, np.clip(body + detail * there, 0.03, 1), 0)
    xs = (np.linspace(left, right, columns) * w - x0).astype(int).clip(0, im.width - 1)
    ys = (np.linspace(top, bottom, rows) * w - y0).astype(int).clip(0, im.height - 1)
    net = soft(h, 1.1)[np.ix_(ys, xs)]
    net = np.where(net < 0.06, 0, net)
    # It ends at the wall.
    net[0] = net[-1] = 0
    net[:, 0] = net[:, -1] = 0
    net = net / net.max()
    return ["".join(DIGITS[round(float(v) * 35)] for v in row) for row in net]


def main():
    pack = sys.argv[1]
    print("/** Heights of carved ornaments (see `scripts/kielce-hd/reliefs.py`). */")
    print("export const RELIEFS = {")
    for key, r in RELIEFS.items():
        print(f"  {key}: [")
        for row in heights(pack, *r):
            print(f"    '{row}',")
        print("  ],")
    print("};")


if __name__ == "__main__":
    main()
