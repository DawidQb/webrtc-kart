"""Download the pictures that build.py makes the pack from: python fetch.py <folder>

Poly Haven's materials, leaves and sky (CC0), and photographs of Kielce from Wikimedia Commons
(see README.md for their authors and licences). What is already there is not fetched again.
"""

import json
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from sources import LEAVES, MATERIALS, PHOTOS, SHOPS, SKY

AGENT = {"User-Agent": "kielce-hd-textures/1.0"}


def get(url: str) -> bytes:
    for attempt in range(8):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == 7:
                raise
            time.sleep(min(120, int(e.headers.get("retry-after") or 5) + 1))
    raise RuntimeError(url)


def save(path: Path, url: str) -> None:
    if path.exists():
        return
    data = get(url)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    print(f"{path.name}  {len(data) // 1024} KB", flush=True)


def polyhaven(folder: Path, name: str, maps: dict[str, str], size: str) -> None:
    """`maps`: the site's name for a map, and what to call it here."""
    if all((folder / f"{name}_{m}.{'png' if m == 'alpha' else 'jpg'}").exists() for m in maps.values()):
        return
    files = json.loads(get(f"https://api.polyhaven.com/files/{name}"))
    for theirs, ours in maps.items():
        found = files.get(theirs) or files.get(theirs.lower())
        if not found:
            print(f"{name}: no {theirs} (has {', '.join(files)})", flush=True)
            continue
        kind = "png" if ours == "alpha" else "jpg"
        save(folder / f"{name}_{ours}.{kind}", found[size][kind]["url"])


def main() -> None:
    root = Path(sys.argv[1])
    maps = {"Diffuse": "col", "nor_gl": "nor", "Rough": "rough", "AO": "ao"}
    with ThreadPoolExecutor(6) as pool:
        jobs = [
            pool.submit(polyhaven, root / "materials", m, maps, size)
            for m, size in {(v["from"], v.get("res", "1k")) for v in MATERIALS.values()}
        ]
        jobs += [pool.submit(polyhaven, root / "leaves", n, m, "1k") for n, m in LEAVES.items()]
        hdr = "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr"
        jobs.append(pool.submit(save, root / "sky.hdr", f"{hdr}/4k/{SKY}_4k.hdr"))
        jobs += [pool.submit(save, root / "shops" / f"{n}.hdr", f"{hdr}/2k/{n}_2k.hdr") for n in SHOPS]
        for j in jobs:
            j.result()
    # One at a time and slowly, as Commons asks.
    for name, photo in PHOTOS.items():
        path = root / "photos" / f"{name}.jpg"
        if not path.exists():
            save(path, photo["url"])
            time.sleep(3)


main()
