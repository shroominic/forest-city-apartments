# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely==2.2.0", "scipy>=1.14,<2"]
# ///
"""Place the 2017 Starview Bay typical-floor markers on the island model.

Run: uv run scripts/register_starview_stacks.py /path/to/brochure.pdf

Source: the Country Garden Pacificview floor-plan brochure linked for each
block in src/apartments/published-plates.json. Page 2 is a north-up key plan.
To inspect the calibration, render page 2 at 175 dpi (5099 × 2343 pixels).
Crop the rectangle with top-left (2730, 210) and size 1850 × 330 pixels.

scripts/starview-keyplan.json gives [x, y] positions within that crop, with y
increasing down. For each printed block, "markers" lists the centers of badges
01 through its last number in printed order. "hull" independently traces the
outer corners of its printed tower. The fill shadow is outside this outline.
The source stack numbers refer to a typical plan. They do not identify a
specific floor's door numbers or the positions of individual interior walls.
"""

import argparse
import cmath
import hashlib
import json
import math
from pathlib import Path

from scipy.optimize import minimize
from shapely import MultiPoint, Point, Polygon
from shapely.affinity import affine_transform

ROOT = Path(__file__).resolve().parents[1]
PDF_SHA256 = "8e67886aa256bb06c728f4c8a90fa291dc0f37f2dae491e4e550b1b89695caef"


def read(relative):
    return json.loads((ROOT / relative).read_text())


def page_point(pair):
    return complex(pair[0], -pair[1])


def center(shape):
    return complex(shape.centroid.x, shape.centroid.y)


def map_outline(raw):
    rings = [list(zip(values[::2], values[1::2])) for values in raw["r"]]
    return Polygon(rings[0], rings[1:])


def fit_estate(pairs):
    """The named block layout determines the direction and approximate scale."""
    source_mean = sum(p[0] for p in pairs) / len(pairs)
    mapped_mean = sum(p[1] for p in pairs) / len(pairs)
    scale = sum((s - source_mean).conjugate() * (m - mapped_mean) for s, m in pairs)
    scale /= sum(abs(s - source_mean) ** 2 for s, _ in pairs)
    return scale, mapped_mean - scale * source_mean


def register(source, footprint, estate_scale):
    """Match the two independently traced envelopes without reflecting either one."""
    target = footprint.convex_hull
    src_center, dst_center = center(source), center(target)

    def transform(params):
        angle, factor, dx, dy = params
        scale = estate_scale * factor * cmath.exp(1j * math.radians(angle))
        return scale, dst_center + complex(dx, dy) - scale * src_center

    def overlap(params):
        a, b = transform(params)
        hull = affine_transform(source, [a.real, -a.imag, a.imag, a.real, b.real, b.imag])
        intersection = hull.intersection(target).area
        return intersection / (hull.area + target.area - intersection)

    result = minimize(lambda p: 1 - overlap(p), (0, 1, 0, 0), method="Powell",
                      bounds=[(-15, 15), (.75, 1.25), (-4, 4), (-4, 4)],
                      options={"xtol": 1e-7, "ftol": 1e-10})
    scale, offset = transform(result.x)
    return scale, offset, overlap(result.x)


def main(pdf):
    if hashlib.sha256(pdf.read_bytes()).hexdigest() != PDF_SHA256:
        raise ValueError("Area calibration requires the cited edition of the floor-plan brochure")

    rules = read("scripts/starview-keyplan.json")
    plates = read("src/apartments/published-plates.json")
    scene = {b["id"]: b for b in read("public/data/scene.json")["buildings"]}
    block_ids = {}
    for way in read("data/raw/osm/osm.json")["elements"]:
        tags = way.get("tags", {})
        key = 'osm:w' + str(way['id'])
        if way["type"] == "way" and tags.get("addr:street") == "Starview Bay" and key in plates:
            block = tags["addr:housenumber"]
            if block in block_ids:
                raise ValueError(f"Duplicate Starview block address {block}")
            block_ids[block] = key
    if rules.keys() != block_ids.keys():
        raise ValueError("Starview calibration and published block inventory differ")

    source = {b: MultiPoint([(x, -y) for x, y in rule["hull"]]).convex_hull
              for b, rule in rules.items()}
    mapped = {b: map_outline(scene[key]) for b, key in block_ids.items()}
    pairs = [(center(source[b]), center(mapped[b])) for b in rules]
    estate_scale, estate_offset = fit_estate(pairs)

    output = {}
    scores = []
    for block, rule in rules.items():
        key = block_ids[block]
        markers = rule["markers"]
        if len(markers) != plates[key]["unitCount"] or len(set(map(tuple, markers))) != len(markers):
            raise ValueError(f"Incomplete or repeated printed marker set on {block}")
        estate_guess = estate_scale * center(source[block]) + estate_offset
        if abs(estate_guess - center(mapped[block])) > 20:
            raise ValueError(f"Printed address is inconsistent with the estate layout on {block}")
        scale, offset, score = register(source[block], mapped[block], estate_scale)
        if score < .80:
            raise ValueError(f"Source and map envelopes disagree on {block}: IoU {score:.3f}")
        transformed = [scale * page_point(p) + offset for p in markers]
        points = [[round(p.real, 2), round(p.imag, 2)] for p in transformed]
        for number, xy in enumerate(points, 1):
            if not mapped[block].contains(Point(xy)):
                raise ValueError(f"Mapped marker outside footprint on {block} stack {number:02d}")
        output[key] = points
        scores.append(score)
        print(f"{block:>2}  {len(points):2d} stacks  hull IoU {score:.3f}"
              f"  rotation {math.degrees(cmath.phase(scale)):5.1f}°  scale {abs(scale):.3f} m/px")

    destination = ROOT / "src/apartments/starview-stacks.json"
    rows = [f'  "{key}": ' + json.dumps(output[key], separators=(",", ":")) for key in sorted(output)]
    destination.write_text("{\n" + ",\n".join(rows) + "\n}\n")
    print(f"Wrote {len(output)} Starview blocks and {sum(map(len, output.values()))} typical stacks."
          f" Minimum hull IoU {min(scores):.3f}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brochure", type=Path)
    main(parser.parse_args().brochure)
