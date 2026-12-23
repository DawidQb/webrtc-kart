"""Fetch the open map round the town (Overture Maps) into <out dir>/geo/*.parquet.

Usage: fetch_map.py <town> <sources dir>
"""

import os
import sys
from concurrent.futures import ThreadPoolExecutor

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as pf
import pyarrow.parquet as pq

from geo import TOWN

RELEASE = "overturemaps-us-west-2/release/2026-12-16.0"
WEST, SOUTH, EAST, NORTH = TOWN.MAP_BOX
OUT = sys.argv[2] + "/geo"
os.makedirs(OUT, exist_ok=True)

s3 = pf.S3FileSystem(
    anonymous=True,
    region="us-west-2",
    proxy_options=os.environ.get("HTTPS_PROXY"),
    tls_ca_file_path=os.environ.get("SSL_CERT_FILE"),
)


def fetch(job):
    theme, kind = job
    data = ds.dataset(f"{RELEASE}/theme={theme}/type={kind}", filesystem=s3, format="parquet")
    box = lambda k: pc.field("bbox", k)
    inside = (box("xmin") < EAST) & (box("xmax") > WEST) & (box("ymin") < NORTH) & (box("ymax") > SOUTH)
    table = data.to_table(filter=inside)
    pq.write_table(table, f"{OUT}/{kind}.parquet")
    print(kind, table.num_rows, flush=True)


JOBS = [
    ("base", "water"), ("base", "land_use"), ("base", "land"), ("base", "land_cover"),
    ("base", "infrastructure"), ("transportation", "segment"), ("buildings", "building"),
]
with ThreadPoolExecutor(4) as pool:
    list(pool.map(fetch, JOBS))
