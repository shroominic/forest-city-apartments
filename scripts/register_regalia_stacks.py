# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy==2.2.1", "pymupdf==2.2", "scipy==1.15.1", "shapely==2.2.0"]
# ///
"""Register the eight Regalia Park typical-floor diagrams to the island map.

Run: uv run scripts/register_regalia_stacks.py /path/to/brochure.pdf

The input is the October 2017 Country Garden Pacificview brochure (page 2).
Its URL is in src/apartments/published-plates.json. The PDF hash checks the
edition. The numbered marks below were read from the raster drawing and checked
against the larger north-up precinct sheet at
https://forestcitycindy.com/assets/apartments-plan-1.jpg .

The output indexes coordinates by the printed stack number (01 is index 0).
They are typical positions, not certified boundaries or postal addresses.
"""

import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pymupdf
from scipy import ndimage
from scipy.optimize import minimize
from scipy.spatial import cKDTree
from shapely import MultiPoint, Point, Polygon
from shapely.affinity import affine_transform

ROOT = Path(__file__).resolve().parents[1]
SOURCE_SHA256 = "8e67886aa256bb06c728f4c8a90fa291dc0f37f2dae491e4e550b1b89695caef"

# Number-marker centers in the diagram at 175 dpi. Pixel (0,0) is (2695,580)
# from the top-left of the uncropped page. Each list follows the printed numbers.
MARKERS = {
    "A": [(113,80),(126,62),(137,66),(148,69),(160,70),(171,73),(183,74),(194,76),
          (220,75),(220,86),(220,98),(194,97),(183,99),(172,101),(160,102),(148,102),
          (138,106),(127,109),(113,91)],
    "B": [(223,143),(246,143),(270,144),(292,146),(292,168),(269,174),(246,173),(223,174)],
    "C": [(103,199),(121,190),(132,193),(144,195),(156,198),(169,200),(194,195),(195,206),
          (195,219),(195,232),(168,226),(157,228),(145,231),(132,234),(121,238),(105,227)],
    "D": [(284,240),(306,245),(332,241),(360,248),(360,266),(331,274),(305,271),(284,276)],
    "E": [(122,311),(136,295),(146,298),(157,302),(169,301),(180,304),(192,305),(203,308),
          (228,306),(228,318),(228,329),(203,329),(192,330),(180,331),(170,334),(157,334),
          (146,338),(136,342),(123,323)],
    "F": [(381,348),(428,339),(428,378),(381,388)],
    "G": [(193,411),(206,394),(217,398),(227,402),(240,401),(250,404),(262,405),(274,407),
          (299,405),(299,417),(299,429),(274,428),(263,429),(251,431),(240,433),(227,434),
          (217,437),(207,440),(193,423)],
    "H": [(302,491),(323,491),(346,491),(368,491),(389,495),(389,517),(367,523),(345,524),
          (323,523),(303,523)],
}
# On these three raster diagrams, lettering, low contrast and the garden
# fragment the colour mask at the ends. These are visible outer corners
# of the diagram, sampled in the same page coordinates as its labels.
OUTER_CORNERS = {
    "B": [(213,143),(219,132),(245,134),(269,134),(299,137),(300,177),
          (271,181),(245,182),(222,183),(212,175)],
    "C": [(97,193),(116,181),(127,182),(173,195),(186,188),(204,187),
          (204,238),(186,239),(123,243),(97,234)],
    "H": [(292,491),(297,481),(323,482),(348,482),(367,482),(397,485),
          (397,528),(374,531),(344,532),(322,532),(301,533),(293,526)],
}
# Distinct fill colours used by the brochure for these apartment series (RGB).
INK = {"Y288": (244,234,118), "Y220": (176,199,85), "Y225": (147,209,231),
       "Y222": (155,94,150), "Y223": (137,127,181), "Y221": (231,177,74)}


def diagram(page):
    scale = pymupdf.Matrix(175 / 72, 175 / 72)
    pixels = page.get_pixmap(matrix=scale, alpha=False)
    array = np.frombuffer(pixels.samples, dtype=np.uint8).reshape(pixels.h, pixels.w, 3)
    return array[580:1210, 2695:3235].astype(float)


def source_outline(image, positions, color):
    # Isolate the room colour near the numbers; remove unconnected garden and
    # type-label pixels before measuring the convex envelope of the floor plan.
    xmin, ymin = positions.min(axis=0) - 20
    xmax, ymax = positions.max(axis=0) + 21
    region = image[ymin:ymax, xmin:xmax]
    mask = np.linalg.norm(region - color, axis=2) < 40
    py, px = np.indices(mask.shape)
    coords = np.column_stack((px.ravel() + xmin, py.ravel() + ymin))
    nearest, _ = cKDTree(positions).query(coords)
    mask &= nearest.reshape(mask.shape) < 17
    components, count = ndimage.label(ndimage.binary_closing(mask, iterations=2))
    accepted = np.zeros(mask.shape, dtype=bool)
    for i in range(1, count + 1):
        blob = components == i
        if blob.sum() >= 10 and nearest.reshape(mask.shape)[blob].min() <= 5:
            accepted |= blob
    yy, xx = np.nonzero(accepted)
    return MultiPoint(np.column_stack((xx + xmin, -(yy + ymin)))).convex_hull


def transform(source, target, estate_scale):
    # The north arrows on both primary and comparison sheets point up. Fit a
    # similarity (rotation, uniform scale, translation) with that orientation.
    origin = complex(source.centroid.x, source.centroid.y)
    center = complex(target.centroid.x, target.centroid.y)

    def coefficients(params):
        angle, scale, dx, dy = params
        a = estate_scale * scale * np.exp(1j * np.deg2rad(angle))
        b = center + complex(dx, dy) - a * origin
        return a, b

    def score(params):
        a, b = coefficients(params)
        fitted = affine_transform(source, [a.real, -a.imag, a.imag, a.real, b.real, b.imag])
        intersection = fitted.intersection(target).area
        return intersection / (fitted.area + target.area - intersection)

    bounds = [(-18, 18), (0.70, 1.45), (-8, 8), (-8, 8)]
    best = minimize(lambda p: 1 - score(p) + .0002 * abs(p[0]), [0, 1, 0, 0],
                    bounds=bounds, method="Powell")
    return coefficients(best.x), score(best.x), best.x[0]


def register(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("This PDF is not the October 2017 edition used for calibration")
    with pymupdf.open(path) as pdf:
        image = diagram(pdf[1])
    directory = ROOT / "src/apartments"
    plates = json.loads((directory / "published-plates.json").read_text())
    scene = json.loads((ROOT / "public/data/scene.json").read_text())
    blocks = {b["blk"]: b for b in scene["buildings"] if b.get("label") == "Regalia Park"}
    if set(blocks) != set(MARKERS):
        raise ValueError("Mapped Regalia block names no longer match the diagrams")

    source, footprints = {}, {}
    for block, points in MARKERS.items():
        b = blocks[block]
        published = plates[b["id"]]
        if len(points) != published["unitCount"] or len(set(points)) != len(points):
            raise ValueError(f"Unexpected stack count in block {block}")
        if block in OUTER_CORNERS:
            source[block] = MultiPoint([(x, -y) for x, y in OUTER_CORNERS[block]]).convex_hull
        else:
            source[block] = source_outline(image, np.array(points), INK[published["type"]])
        rings = [list(zip(ring[::2], ring[1::2])) for ring in b["r"]]
        footprints[block] = Polygon(rings[0], rings[1:])

    def centers(shapes):
        return np.array([complex(p.centroid.x, p.centroid.y) for p in shapes.values()])
    diagram_centers, mapped_centers = centers(source), centers(footprints)
    diagram_centers -= diagram_centers.mean()
    mapped_centers -= mapped_centers.mean()
    estate_scale = np.vdot(diagram_centers, mapped_centers) / np.vdot(diagram_centers, diagram_centers)
    if abs(np.angle(estate_scale, deg=True)) > 6:
        raise ValueError("Estate orientation no longer agrees with the printed north arrow")

    registered = {}
    for block, points in MARKERS.items():
        footprint = footprints[block]
        (a, b), score, turn = transform(source[block], footprint.convex_hull, estate_scale)
        fitted = [a * complex(x, -y) + b for x, y in points]
        coords = [[round(p.real, 2), round(p.imag, 2)] for p in fitted]
        print(f"Regalia {block}: {len(points):2d} stacks, hull IoU {score:.3f}, rotation correction {turn:.1f}°")
        if score < .82 or not all(footprint.contains(Point(p)) for p in coords):
            raise ValueError(f"Registration failed for block {block}")
        if block == "F":
            c = footprint.centroid
            corners = [(x > c.x, y > c.y) for x, y in coords]
            if corners != [(False, True), (True, True), (True, False), (False, False)]:
                raise ValueError("Owner-confirmed northeast location must be brochure stack 02")
        registered[blocks[block]["id"]] = coords
    rows = ['  ' + json.dumps(k) + ': ' + json.dumps(v, separators=(',', ':')) for k, v in sorted(registered.items())]
    (directory / "regalia-stacks.json").write_text("{\n" + ",\n".join(rows) + "\n}\n")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: uv run scripts/register_regalia_stacks.py BROCHURE.pdf")
    register(Path(sys.argv[1]))
