# /// script
# requires-python = ">=3.10"
# dependencies = ["shapely>=2,<3"]
# ///
"""Register numbered typical stacks in Cerulean Bay and Nigella Park.

Run: uv run scripts/register_coastal_stacks.py /path/to/October2017Brochure.pdf

Country Garden Pacificview's October 2017 Floorplan Brochure, p. 2, is linked
from published-plates.json. The PDF hash below identifies the exact edition.
Render page 2 with pdftoppm at 175 dpi (5099 x 2343 pixels). Coordinates below
are pixels in these two enlarged, north-up crops of that rendering:
  Cerulean: crop 460x365 at (3125,1010), enlarge by 2.
  Nigella:  crop 280x270 at (4360,411), enlarge by 2.5.

Markers are the centers of the printed digits, in printed order. Cross-check:
Country Garden Pacificview, Luxury Residence Brochure, p. 2 (2025 edition)
https://forestcity-mm2h.com/wp-content/uploads/2026/08/Luxury20Residence20Brochure.pdf#page=2
shows the same numbers and positions in all six blocks. Both Nigella plans
place 01 northeast of 02. Both Cerulean plans place 01 southwest in A/B,
west in C/D; the four blocks have 8, 8, 6, 4 stacks respectively.

The orientation and scale of each estate come from its block centers. Each
orientation-preserving similarity below fits its colored block outline to the
mapped footprint, maximizing convex-hull overlap, with a 0.8 m interior
margin for markers. The rounded overlap is recorded beside each block.
Independent fits to the concave outlines preserve the same nearest numbered
positions. Cerulean A/B/C have simpler mapped roof outlines (82–85% hull
overlap). Treat their marker coordinates as approximate sectors. These
markers establish typical stack locations, not surveyed walls or door numbers.
"""

import hashlib
import json
from pathlib import Path
import sys

from shapely import Point, Polygon

ROOT = Path(__file__).resolve().parents[1]
SOURCE_SHA256 = "8e67886aa256bb06c728f4c8a90fa291dc0f37f2dae491e4e550b1b89695caef"

# OSM way: (complex scale/rotation, translation, printed marker centers).
CALIBRATION = {
    # Cerulean A, 83.7% hull overlap.
    "osm:w549537059": (0.2751991717-0.0873734669j, -121.1011835677+227.1175308480j,
        [(138, 351), (143, 310), (150, 263), (160, 223), (207, 229), (206, 271), (198, 315), (192, 361)]),
    # Cerulean B, 84.7% hull overlap.
    "osm:w549537058": (0.3179185576-0.1123783016j, -124.5177663686+263.6069528578j,
        [(293, 385), (301, 346), (318, 312), (341, 279), (374, 294), (374, 328), (356, 368), (341, 402)]),
    # Cerulean C, 82.4% hull overlap.
    "osm:w549537055": (0.3131589368-0.1455028819j, -100.0561372882+297.4373939250j,
        [(446, 439), (475, 402), (510, 367), (550, 394), (523, 439), (490, 479)]),
    # Cerulean D, 96.4% hull overlap.
    "osm:w549537054": (0.2774736672-0.0209654348j, -118.2831249653+221.2525022613j,
        [(547, 579), (600, 529), (648, 586), (598, 641)]),
    # Nigella A, 93.5% hull overlap.
    "osm:w936677717": (0.2311636497+0.0178222989j, 561.2809853989+536.1764103143j,
        [(444, 139), (372, 211)]),
    # Nigella B, 97.6% hull overlap.
    "osm:w936677716": (0.2312057873-0.0012023628j, 566.3775788986+548.2497447437j,
        [(411, 413), (333, 491)]),
}


def build(pdf):
    if hashlib.sha256(pdf.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("Expected the October 2017 Floorplan Brochure.")
    scene = json.loads((ROOT / "public/data/scene.json").read_text())
    buildings = {b["id"]: b for b in scene["buildings"]}
    folder = ROOT / "src/apartments"
    plates = json.loads((folder / "published-plates.json").read_text())
    registrations = {}
    for key, (rotation_scale, translation, markers) in CALIBRATION.items():
        rings = [list(zip(r[::2], r[1::2])) for r in buildings[key]["r"]]
        footprint = Polygon(rings[0], rings[1:])
        if len(markers) != plates[key]["unitCount"] or len(set(markers)) != len(markers):
            raise ValueError(f"Incomplete or repeated labels in {key}")
        points = []
        for x, y in markers:
            world = rotation_scale * complex(x, -y) + translation
            position = [round(world.real, 2), round(world.imag, 2)]
            if not footprint.buffer(-0.75).contains(Point(position)):
                raise ValueError(f"Printed marker falls outside the calibrated interior of {key}")
            points.append(position)
        registrations[key] = points
    rows = [f'  "{key}": ' + json.dumps(points, separators=(",", ":"))
            for key, points in sorted(registrations.items())]
    (folder / "coastal-stacks.json").write_text("{\n" + ",\n".join(rows) + "\n}\n")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: uv run scripts/register_coastal_stacks.py BROCHURE.pdf")
    build(Path(sys.argv[1]))
