"""Build illustrative unit footprints from the island model and its archived OSM data.

Run: uv run --python 3.12 --with shapely==2.2.0 scripts/build_apartment_plans.py
The browser reuses one plate per tower. Registered brochure markers define the
approximate stack positions where available. Remaining towers use model rows.
Both methods clip unit boundaries to the mapped building and its courtyards.
"""

import json
import math
from pathlib import Path

from shapely import LineString, MultiPoint, Point, Polygon, box, voronoi_polygons
from shapely.affinity import rotate
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
TARGET_UNIT_AREA_M2 = 92
MIN_UNIT_AREA_M2 = 32
CORRIDOR_HALF_WIDTH_M = 1
# Stable model slots U1–U4 in Regalia F run SW, SE, NW, NE. Keep the
# confirmed U4 apartment and its waitlist at the same physical corner.
PRINTED_STACK_BY_SLOT = {"osm:w1218029941": [4, 3, 1, 2]}


def polygons(shape):
    """GEOS may return lines when a clip just touches a vertex."""
    if shape.is_empty:
        return []
    if isinstance(shape, Polygon):
        return [shape]
    if hasattr(shape, "geoms"):
        return [part for child in shape.geoms for part in polygons(child)]
    return []


def unpack_ring(values):
    return list(zip(values[::2], values[1::2]))


def pack_polygon(shape):
    shape = orient(shape, sign=1.0)
    rings = [shape.exterior, *shape.interiors]
    return [
        [round(value, 3) for point in list(ring.coords)[:-1] for value in point]
        for ring in rings
    ]


def interior_point(shape):
    # A centroid in a courtyard or outside a concave bay is a poor focus point.
    point = shape.centroid
    if not shape.contains(point):
        point = shape.representative_point()
    return [round(point.x, 3), round(point.y, 3)]


def long_axis_angle(shape):
    rect = shape.minimum_rotated_rectangle
    points = list(rect.exterior.coords)
    edges = [LineString(points[index:index + 2]) for index in (0, 1)]
    a, b = max(edges, key=lambda edge: edge.length).coords
    # Normalize to one orientation, regardless of the input ring's winding.
    return (math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) + 90) % 180 - 90


def split_row(row, count):
    """Split a connected bank into near-equal areas along the building's long axis."""
    min_x, min_y, max_x, max_y = row.bounds
    cuts = [min_x]
    for slot in range(1, count):
        target = row.area * slot / count
        low, high = cuts[-1], max_x
        for _ in range(22):
            mid = (low + high) * 0.5
            if row.intersection(box(min_x, min_y, mid, max_y)).area < target:
                low = mid
            else:
                high = mid
        cuts.append((low + high) * 0.5)
    cuts.append(max_x)
    pieces = []
    for start, end in zip(cuts, cuts[1:]):
        clipped = row.intersection(box(start, min_y, end, max_y))
        # A concave facade can leave a disconnected tip in the same slice.
        # Keep the largest connected part; unassigned ends stay common space.
        pieces.append(max(polygons(clipped), key=lambda p: p.area))
    return pieces


def row_counts(rows, planned_count):
    if planned_count is None:
        return [max(1, round(row.area / TARGET_UNIT_AREA_M2)) for row in rows]
    if planned_count < len(rows):
        raise ValueError("Published count is smaller than the number of separate rows")
    # Each connected row gets at least one unit. Place further divisions where
    # their addition brings units on opposite sides closest in area.
    counts = [1] * len(rows)
    for _ in range(planned_count - len(rows)):
        chosen = max(range(len(rows)), key=lambda i: rows[i].area / (counts[i] + 0.5))
        counts[chosen] += 1
    return counts


def build_plate(footprint, planned_count=None):
    angle = long_axis_angle(footprint)
    origin = footprint.centroid.coords[0]
    aligned = rotate(footprint, -angle, origin=origin)
    min_x, min_y, max_x, max_y = aligned.bounds
    middle = (min_y + max_y) * 0.5
    rows = [
        box(min_x, min_y, max_x, middle - CORRIDOR_HALF_WIDTH_M),
        box(min_x, middle + CORRIDOR_HALF_WIDTH_M, max_x, max_y),
    ]
    connected_rows = []
    for band in rows:
        parts = polygons(aligned.intersection(band))
        connected_rows.extend(sorted((p for p in parts if p.area >= MIN_UNIT_AREA_M2),
                                     key=lambda p: p.centroid.x))
    units = []
    for row, count in zip(connected_rows, row_counts(connected_rows, planned_count)):
        for unit in split_row(row, count):
            units.append(rotate(unit, angle, origin=origin))
    if not units:
        raise ValueError("Footprint too small for apartment model")
    return units


def plate_from_markers(footprint, positions):
    """Estimate partitions between brochure markers; the source does not give wall geometry."""
    points = MultiPoint(positions)
    if len(set(map(tuple, positions))) < len(positions) or not footprint.contains_properly(points):
        raise ValueError("Registered apartment markers must be distinct and inside the footprint")
    cells = voronoi_polygons(points, extend_to=footprint, ordered=True)
    units = []
    for point, cell in zip(points.geoms, cells.geoms, strict=True):
        # Leave a small joint between units while preserving the mapped facade.
        # Across a concavity, keep only the part connected to this stack marker.
        portions = polygons(footprint.intersection(cell.buffer(-0.1, join_style="mitre")))
        unit = next((p for p in portions if p.contains(point)), None)
        if unit is None:
            raise ValueError(f"Marker has no connected apartment area: {point}")
        units.append(unit)
    return units


def build():
    scene = json.loads((ROOT / "public/data/scene.json").read_text())
    osm = json.loads((ROOT / "data/raw/osm/osm.json").read_text())
    published = json.loads((ROOT / "src/apartments/published-plates.json").read_text())
    positions = {}
    for filename in ("stack-positions.json", "regalia-stacks.json", "coastal-stacks.json", "starview-stacks.json"):
        source = json.loads((ROOT / "src/apartments" / filename).read_text())
        if source.keys() & positions.keys():
            raise ValueError(f"Duplicate tower registration in {filename}")
        positions.update(source)
    if positions.keys() - published.keys():
        raise ValueError("Registered apartment positions require a block-matched published plan")
    ways = {e["id"]: e.get("tags", {}) for e in osm["elements"] if e["type"] == "way"}
    records = {}
    for b in scene["buildings"]:
        typical_plate = published.get(b["id"])
        if not b.get("isl") or (b["k"] != "residential" and not typical_plate):
            continue
        outline, *holes = map(unpack_ring, b["r"])
        footprint = Polygon(outline, holes)
        if not footprint.is_valid:
            raise ValueError(f"Invalid footprint {b['id']}")
        tags = ways[int(b["id"].removeprefix("osm:w"))]
        record = {"center": interior_point(footprint), "areaM2": round(footprint.area, 1)}
        if raw_levels := tags.get("building:levels"):
            record["mappedFloors"] = int(raw_levels)
        if street := tags.get("addr:street"):
            record["street"] = street
        if b.get("st") != "villa":
            planned_count = typical_plate["unitCount"] if typical_plate else None
            markers = positions.get(b["id"])
            if markers is None:
                plate = build_plate(footprint, planned_count)
            else:
                if len(markers) != planned_count:
                    raise ValueError(f"Published count and marker count disagree for {b['id']}")
                stack_order = PRINTED_STACK_BY_SLOT.get(b["id"])
                if stack_order:
                    if sorted(stack_order) != list(range(1, planned_count + 1)):
                        raise ValueError(f"Invalid printed stack order for {b['id']}")
                    markers = [markers[n - 1] for n in stack_order]
                    record["stackOrder"] = stack_order
                plate = plate_from_markers(footprint, markers)
                record["registeredMarkers"] = True
            if planned_count is not None and len(plate) != planned_count:
                raise ValueError(f"Plate count does not match published plan for {b['id']}")
            # Check actual exported, rounded coordinates; tolerance is one millimetre.
            slots = []
            for shape in plate:
                rings = pack_polygon(shape)
                outer, *inner = map(unpack_ring, rings)
                rounded = Polygon(outer, inner)
                if not rounded.is_valid or not footprint.buffer(0.001).covers(rounded):
                    raise ValueError(f"Unit boundary outside {b['id']}")
                slots.append(rounded)
            if sum(p.area for p in slots) - unary_union(slots).area > 0.05:
                raise ValueError(f"Overlapping units in {b['id']}")
            record["plate"] = []
            for index, slot in enumerate(slots):
                center = markers[index] if markers else interior_point(slot)
                if not slot.contains(Point(center)):
                    raise ValueError(f"Unit center outside rounded slot {index + 1} in {b['id']}")
                record["plate"].append({
                    "rings": pack_polygon(slot), "center": center, "areaM2": round(slot.area, 1),
                })
        records[b["id"]] = record
    missing = published.keys() - records.keys()
    if missing:
        raise ValueError(f"Published plate missing from island model: {sorted(missing)}")
    output = ROOT / "src/apartments/footprints.json"
    output.write_text(json.dumps(records, separators=(",", ":")) + "\n")
    print(f"{len(records)} footprints with modeled homes, "
          f"{sum('plate' in b for b in records.values())} tower plates, "
          f"{len(published)} with published counts, {len(positions)} with registered markers")


if __name__ == "__main__":
    build()
