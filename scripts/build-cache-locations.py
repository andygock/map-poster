"""Build the cache manager's offline place reference from bundled GeoNames data."""

import gzip
import json
import math
from pathlib import Path

directory = Path(__file__).resolve().parents[1] / "public" / "maps" / "places"
cells = {}

for bucket in json.loads((directory / "index.json").read_text(encoding="utf-8")):
    with gzip.open(directory / f"{bucket}.json.gz", "rt", encoding="utf-8") as source:
        for _, name, lat, lon, country, _region, population, *_ in json.load(source):
            # Keep one reference place per half-degree cell, favouring larger centres.
            cell = (math.floor(lat * 2), math.floor(lon * 2))
            if cell not in cells or population > cells[cell][-1]:
                cells[cell] = [name, round(lat, 5), round(lon, 5), country, population]

encoded = json.dumps(
    [cells[cell] for cell in sorted(cells)], ensure_ascii=False, separators=(",", ":")
).encode("utf-8")
(directory / "cache-locations.json.gz").write_bytes(gzip.compress(encoded, mtime=0))
