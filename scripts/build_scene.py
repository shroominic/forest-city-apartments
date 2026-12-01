#!/usr/bin/env python3
"""Build the three.js scene data for Forest City from OpenStreetMap and the extra datasets in attempts/*/out.

Run:  uv run --python 3.12 --with shapely --with numpy --with pillow --with scipy scripts/build_scene.py

Outputs (public/data/):
  scene.json      land, areas, roads, rails, buildings, lines, labels   (local metres: [east, north])
  trees.bin       Float32 x4 per tree: east, north, scale, type
  sdf_wide.png    8-bit distance-to-land (0..255 = 0..320 m) for the water shader
  sdf_core.png    same, CORE bbox

Page rules: the main island is the subject (content cropped at meta.boundary),
scene.pins are the only map tags, island buildings carry label/blk/blkSrc, no footprint stands in water,
no tree stands on sand.
"""
import json, math, random, re, struct, sys, time
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from shapely import make_valid, prepare
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, shape
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)

ORIGIN_LAT, ORIGIN_LON = 1.3360, 103.5930
MLAT, MLON = 110574.0, 111289.7
WIDE = (103.540, 1.300, 103.665, 1.395)
CORE = (103.565, 1.318, 103.625, 1.362)
FLOOR_H = 3.15

# main island is the subject: fog / clouds from `clear`, content cropped just past `outer`
BOUNDARY = {"cx": -450, "cn": 220, "clear": 2000, "outer": 3200}
CROP_R = BOUNDARY["outer"] + 100
TERR = ROOT / "attempts/terrain-imagery/out"
# school and college names are kept off the page
BANNED = re.compile(r"school|sekolah|\bSKA?\b|\bSJK|\bSMK|kindergarten|tadika|\bcollege\b|kolej|universit|academy|"
                    r"campus|madrasah|maahad|学校|學校|学院|學院", re.I)


def clean(name):
    return None if not name or BANNED.search(str(name)) else name


def proj(lon, lat):
    return ((lon - ORIGIN_LON) * MLON, (lat - ORIGIN_LAT) * MLAT)


def rect_m(b):
    x0, y0 = proj(b[0], b[1])
    x1, y1 = proj(b[2], b[3])
    return (x0, y0, x1, y1)


WIDE_M, CORE_M = rect_m(WIDE), rect_m(CORE)
BW, BC = box(*WIDE_M), box(*CORE_M)

t0 = time.time()
osm = json.load(open(ROOT / "data/raw/osm/osm.json"))
els = osm["elements"]
nodes = {}
ways = {}
rels = []
for e in els:
    if e["type"] == "node":
        nodes[e["id"]] = proj(e["lon"], e["lat"])
    elif e["type"] == "way":
        # Overpass prints relation-member ways twice (second time without tags): keep the tagged copy
        if e["id"] not in ways or "tags" in e:
            ways[e["id"]] = e
    else:
        rels.append(e)
print(f"osm: {len(nodes)} nodes, {len(ways)} ways, {len(rels)} relations ({time.time()-t0:.1f}s)")


def way_pts(w):
    return [nodes[n] for n in w.get("nodes", []) if n in nodes]


def rnd(v):
    return round(v, 1)


def flat(coords):
    out = []
    for x, y in coords:
        out.append(rnd(x))
        out.append(rnd(y))
    return out


def poly_rings(p):
    """Polygon -> [outer, hole, ...] as flat lists, outer CCW, holes CW, no repeated last point."""
    p = Polygon(p.exterior, p.interiors)
    from shapely.geometry.polygon import orient
    p = orient(p, 1.0)
    rings = [flat(list(p.exterior.coords)[:-1])]
    for i in p.interiors:
        rings.append(flat(list(i.coords)[:-1]))
    return rings


def polys_of(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    if g.geom_type in ("MultiPolygon", "GeometryCollection"):
        out = []
        for s in g.geoms:
            out += polys_of(s)
        return out
    return []


def lines_of(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == "LineString":
        return [g]
    if g.geom_type in ("MultiLineString", "GeometryCollection"):
        out = []
        for s in g.geoms:
            out += lines_of(s)
        return out
    return []


def way_polygon(w):
    pts = way_pts(w)
    if len(pts) < 4 or pts[0] != pts[-1]:
        return None
    try:
        p = Polygon(pts)
        if not p.is_valid:
            p = make_valid(p)
            ps = polys_of(p)
            if not ps:
                return None
            p = max(ps, key=lambda q: q.area)
        return p if p.area > 0.5 else None
    except Exception:
        return None


def rel_polygons(r):
    outers, inners = [], []
    for m in r.get("members", []):
        if m["type"] != "way" or m["ref"] not in ways:
            continue
        pts = way_pts(ways[m["ref"]])
        if len(pts) < 2:
            continue
        (inners if m.get("role") == "inner" else outers).append(LineString(pts))
    if not outers:
        return []
    try:
        op = unary_union(list(polygonize(unary_union(outers))))
        if inners:
            ip = unary_union(list(polygonize(unary_union(inners))))
            op = op.difference(ip)
        return [p for p in polys_of(make_valid(op)) if p.area > 0.5]
    except Exception:
        return []


# ---------------------------------------------------------------- coastline -> land
coast = []
for w in ways.values():
    if w.get("tags", {}).get("natural") == "coastline":
        pts = way_pts(w)
        if len(pts) >= 2:
            coast.append(LineString(pts))
clipped = [c.intersection(BW) for c in coast]
net = unary_union([BW.boundary] + [c for c in clipped if not c.is_empty])
cells = list(polygonize(net))
tree = STRtree(cells)
votes = [0.0] * len(cells)
for line in coast:
    cs = list(line.coords)
    for a, b in zip(cs[:-1], cs[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy)
        if L < 2:
            continue
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        nx, ny = -dy / L, dx / L  # left of travel direction = land
        off = min(1.5, L * 0.2)
        for i in tree.query(Point(mx + nx * off, my + ny * off), predicate="within"):
            votes[i] += L
        for i in tree.query(Point(mx - nx * off, my - ny * off), predicate="within"):
            votes[i] -= L
land = unary_union([c for c, v in zip(cells, votes) if v > 0])
print(f"coast: {len(coast)} ways -> {len(cells)} cells, land area {land.area/1e6:.1f} km2 of {BW.area/1e6:.1f}")

# ---------------------------------------------------------------- areas
AREA_RULES = [
    ("natural", {"water": "water", "wetland": "wetland", "wood": "forest", "scrub": "scrub", "sand": "sand",
                 "beach": "sand", "shrubbery": "scrub", "heath": "scrub", "grassland": "grass"}),
    ("landuse", {"residential": "residential", "industrial": "industrial", "commercial": "commercial",
                 "retail": "commercial", "grass": "grass", "forest": "forest", "meadow": "grass",
                 "orchard": "orchard", "farmland": "farmland", "construction": "construction",
                 "brownfield": "construction", "reservoir": "water", "basin": "water", "military": "industrial",
                 "plant_nursery": "orchard", "railway": "industrial", "garages": "parking",
                 "recreation_ground": "grass", "village_green": "grass", "cemetery": "grass"}),
    ("leisure", {"park": "park", "pitch": "pitch", "swimming_pool": "pool", "golf_course": "golf",
                 "garden": "park", "water_park": "park", "marina": "marina", "track": "pitch",
                 "playground": "park"}),
    ("golf", {"driving_range": "golf", "green": "green", "fairway": "golf", "bunker": "sand", "tee": "green",
              "water_hazard": "water"}),
    ("amenity", {"parking": "parking", "school": "school"}),
    ("waterway", {"riverbank": "water", "dock": "water"}),
    ("man_made", {"pier": "pier", "bridge": "bridgearea"}),
    ("aeroway", {"helipad": "pitch"}),
]


def area_kind(t):
    for key, mp in AREA_RULES:
        v = t.get(key)
        if v in mp:
            return mp[v]
    return None


areas = []  # (kind, polygon, name)
for w in ways.values():
    t = w.get("tags")
    if not t or "building" in t or "building:part" in t:
        continue
    k = area_kind(t)
    if not k:
        continue
    p = way_polygon(w)
    if p is not None:
        areas.append((k, p, t.get("name")))
for r in rels:
    t = r.get("tags", {})
    if t.get("type") != "multipolygon" or "building" in t:
        continue
    k = area_kind(t)
    if not k:
        continue
    for p in rel_polygons(r):
        areas.append((k, p, t.get("name")))

# inland water is cut out of the land so the sea-level water plane shows through
water_polys = [p for k, p, _ in areas if k == "water"]
# waterways drawn as lines: buffer them into water
WW_W = {"river": 14, "canal": 9, "stream": 3, "drain": 2.5, "ditch": 1.5}
ww_lines = []
for w in ways.values():
    t = w.get("tags", {})
    if t.get("waterway") in WW_W and t.get("tunnel") not in ("yes", "culvert"):
        pts = way_pts(w)
        if len(pts) >= 2:
            ww_lines.append(LineString(pts).buffer(WW_W[t["waterway"]] / 2, cap_style=2, join_style=2))
inland_water = unary_union(water_polys + ww_lines).intersection(BW) if (water_polys or ww_lines) else None
if inland_water is not None and not inland_water.is_empty:
    land = land.difference(inland_water)
land = make_valid(land).simplify(0.4)
land_polys = [p for p in polys_of(land) if p.area > 30]
print(f"land polygons: {len(land_polys)}, vertices {sum(len(p.exterior.coords)+sum(len(i.coords) for i in p.interiors) for p in land_polys)}")

# ---------------------------------------------------------------- main island raster: beach, bare sand
def main_island(polys):
    near = [p for p in polys if -2100 < p.representative_point().x < 1100 and -550 < p.representative_point().y < 1100]
    return max(near, key=lambda p: p.area)


GX0, GY0, GX1, GY1, GS = -2300.0, -800.0, 1500.0, 1300.0, 2.0
GW, GH = int((GX1 - GX0) / GS), int((GY1 - GY0) / GS)
gx_m = GX0 + (np.arange(GW) + 0.5) * GS
gy_m = GY1 - (np.arange(GH) + 0.5) * GS


def raster(geoms):
    img = Image.new("L", (GW, GH), 0)
    dr = ImageDraw.Draw(img)

    def px(c):
        return [((x - GX0) / GS - 0.5, (GY1 - y) / GS - 0.5) for x, y in c]
    for g in geoms:
        for p in polys_of(g):
            dr.polygon(px(p.exterior.coords), fill=255)
            for i in p.interiors:
                dr.polygon(px(i.coords), fill=0)
    return np.asarray(img) > 127


def sample(path, order=0):
    """Resample a north-up lat/lon raster (with sidecar bbox) onto the island grid."""
    bb = json.load(open(path.with_suffix(".json")))["bbox"]
    a = np.asarray(Image.open(path))
    col = (ORIGIN_LON + gx_m / MLON - bb["west"]) / (bb["east"] - bb["west"]) * a.shape[1] - 0.5
    row = (bb["north"] - (ORIGIN_LAT + gy_m / MLAT)) / (bb["north"] - bb["south"]) * a.shape[0] - 0.5
    rr, cc = np.meshgrid(row, col, indexing="ij")
    if a.ndim == 2:
        return ndimage.map_coordinates(a, [rr, cc], order=order, mode="nearest")
    return np.stack([ndimage.map_coordinates(a[..., i].astype(np.float32), [rr, cc], order=order, mode="nearest")
                     for i in range(3)], axis=-1)


def vectorize(mask, simplify=1.6, min_area=60):
    cells = []
    for j in range(GH):
        row = np.flatnonzero(np.diff(np.concatenate(([0], mask[j].astype(np.int8), [0]))))
        top = GY1 - j * GS
        for a, b in zip(row[::2], row[1::2]):
            cells.append(box(GX0 + a * GS, top - GS, GX0 + b * GS, top))
    if not cells:
        return []
    u = unary_union(cells).buffer(1.5).buffer(-1.5).simplify(simplify)
    return [p for p in polys_of(make_valid(u)) if p.area >= min_area]


def big_parts(mask, min_m2):
    lab, n = ndimage.label(mask)
    if not n:
        return mask
    size = np.bincount(lab.ravel()) * GS * GS
    keep = size >= min_m2
    keep[0] = False
    return keep[lab]


ortho = sample(TERR / "ortho_core.jpg", order=1)
r_, g_, b_ = ortho[..., 0], ortho[..., 1], ortho[..., 2]
ortho_sand = (r_ > 165) & (g_ > 150) & (r_ >= g_ - 2) & (r_ - b_ > 20)
bare_sand = sample(TERR / "mask_bare_sand_wide.png") > 127
s2_water = sample(TERR / "watermask_wide_5m.png") > 127

# The OSM coastline runs inland of today's beach in places: add sand that Sentinel-2 shows as dry land
isl0 = main_island(land_polys)
L0 = raster([isl0])
other = raster([p for p in land_polys if p is not isl0])
pond = raster([inland_water]) if inland_water is not None else np.zeros_like(L0)
ext = ortho_sand & ~s2_water & ~L0 & ~other & ~pond & (ndimage.distance_transform_edt(~L0) * GS <= 60)
ext = ndimage.binary_closing(ext | L0, iterations=2) & ~L0 & ~s2_water & ~pond
ext = big_parts(ext, 120)
ext_polys = vectorize(ext, 2.0, 120)
if ext_polys:
    grown = make_valid(unary_union([isl0] + [p.buffer(2.2) for p in ext_polys])).simplify(0.4)
    land_polys = [p for p in land_polys if p is not isl0] + [p for p in polys_of(grown) if p.area > 30]
    land = unary_union(land_polys)
print(f"beach added to the island outline: {sum(p.area for p in ext_polys)/1e4:.1f} ha")

AREA_ORDER = ["residential", "commercial", "industrial", "school", "construction", "farmland", "orchard",
              "grass", "park", "golf", "scrub", "forest", "wetland", "sand", "green", "parking", "pitch",
              "marina", "pier", "bridgearea", "pool"]
areas_out = []
for k, p, name in areas:
    if k == "water":
        continue
    q = p.intersection(BW)
    for pp in polys_of(q):
        if pp.area < 4:
            continue
        pp = pp.simplify(0.3)
        if pp.is_empty or pp.geom_type != "Polygon":
            continue
        nm = clean(name)
        if nm == "Nigella Park":
            nm = "ZuForestCity"
        areas_out.append({"k": "residential" if k == "school" else k, "r": poly_rings(pp), **({"n": nm} if nm else {})})
areas_out.sort(key=lambda a: AREA_ORDER.index(a["k"]) if a["k"] in AREA_ORDER else 0)

# ---------------------------------------------------------------- roads / rails
ROAD_W = {"motorway": 15, "trunk": 14, "primary": 12, "secondary": 10, "tertiary": 8.5, "unclassified": 6.5,
          "residential": 6.5, "service": 4.2, "motorway_link": 8, "trunk_link": 8, "primary_link": 7,
          "secondary_link": 6.5, "tertiary_link": 6, "living_street": 5.5, "pedestrian": 5, "track": 3,
          "footway": 1.8, "path": 1.5, "cycleway": 2.2, "steps": 1.8, "construction": 6, "busway": 7}


def num(s, default=None):
    try:
        return float(str(s).replace("m", "").strip().split(";")[0])
    except Exception:
        return default


roads = []
for w in ways.values():
    t = w.get("tags", {})
    hw = t.get("highway")
    if hw not in ROAD_W or t.get("area") == "yes":
        continue
    pts = way_pts(w)
    if len(pts) < 2:
        continue
    width = num(t.get("width"))
    lanes = num(t.get("lanes"))
    if width is None:
        width = ROAD_W[hw]
        if lanes and hw not in ("footway", "path", "track", "steps", "cycleway"):
            width = max(width if lanes <= 2 else 0, lanes * 3.4 + 1.0)
    bridge = 1 if t.get("bridge") in ("yes", "viaduct", "movable", "cantilever") else 0
    tunnel = 1 if t.get("tunnel") in ("yes", "building_passage") else 0
    layer = int(num(t.get("layer"), 0) or 0)
    ln = LineString(pts)
    for seg in lines_of(ln.intersection(BW)):
        if seg.length < 1:
            continue
        roads.append({"k": hw, "w": rnd(width), "b": bridge, "t": tunnel, "l": layer,
                      "o": 1 if t.get("oneway") == "yes" else 0,
                      "p": flat(seg.simplify(0.15).coords), **({"n": t["name"]} if clean(t.get("name")) else {}),
                      "id": w["id"]})
print("roads:", len(roads))

rails = []
for w in ways.values():
    t = w.get("tags", {})
    rw = t.get("railway")
    if rw not in ("subway", "rail", "light_rail"):
        continue
    pts = way_pts(w)
    if len(pts) < 2 or t.get("service") in ("yard", "siding"):
        continue
    bridge = 1 if t.get("bridge") in ("yes", "viaduct") else 0
    tunnel = 1 if t.get("tunnel") == "yes" else 0
    for seg in lines_of(LineString(pts).intersection(BW)):
        if seg.length > 1:
            rails.append({"k": rw, "b": bridge, "t": tunnel, "l": int(num(t.get("layer"), 0) or 0),
                          "p": flat(seg.simplify(0.2).coords)})
print("rails:", len(rails))

# ---------------------------------------------------------------- beach and unbuilt sand on the main island
isl = main_island(land_polys)
LAND_R = raster(land_polys)
dist_in = ndimage.distance_transform_edt(LAND_R) * GS  # metres from water


def road_lines(skip=()):
    return [LineString(list(zip(r["p"][0::2], r["p"][1::2]))).buffer(r["w"] / 2 + 0.8, cap_style=2)
            for r in roads if r["k"] not in skip]


osm_foot = []  # OSM building footprints near the island (mask for beach / sand)
for w in ways.values():
    if "building" in w.get("tags", {}) or "building:part" in w.get("tags", {}):
        p = way_polygon(w)
        if p is not None and GX0 < p.centroid.x < GX1 and GY0 < p.centroid.y < GY1:
            osm_foot.append(p.buffer(3))
# ---------------- tidy island: this is a pitch map, so the island gets a clean outline instead of the survey one
BEACH_W = 30.0                      # width of the one sand band along the shore (metres)
ISLAND_BOX = box(-2100, -550, 1150, 1100)


def smooth_ring(ring, sigma_m, step=3.0):
    line = LineString(ring.coords)
    n = max(16, int(line.length / step))
    pts = np.array([line.interpolate(i * line.length / n).coords[0] for i in range(n)])
    return ndimage.gaussian_filter1d(pts, sigma_m / (line.length / n), axis=0, mode="wrap")


def smooth(geom, sigma_m, min_hole=800.0, min_area=1500.0):
    """Round every outline, drop small holes (ponds) and small scraps."""
    out = []
    for p in polys_of(make_valid(geom)):
        if p.area < min_area:
            continue
        holes = [smooth_ring(h, sigma_m * 0.8) for h in p.interiors if Polygon(h).area >= min_hole]
        q = make_valid(Polygon(smooth_ring(p.exterior, sigma_m), holes))
        out += [r for r in polys_of(q.simplify(0.5)) if r.area >= min_area]
    return out


protect = unary_union(osm_foot + road_lines(("footway", "path", "steps", "track")))   # never cut these away
tidy = []
for p in land_polys:
    if not ISLAND_BOX.contains(p.representative_point()):
        continue
    if p is not isl:                          # breakwater: only rounded; tiny islets are dropped
        tidy += smooth(p, 4.0)
        continue
    q = p.buffer(11).buffer(-11)              # fill notches, slits and thin ponds (under 22 m wide)
    q = q.buffer(-10).buffer(10)              # cut off thin spits and hooks (under 20 m wide)
    q = unary_union([q, protect.intersection(p).buffer(2)]).buffer(5).buffer(-5)
    tidy += smooth(q, 9.0)
land_polys = [p for p in land_polys if not ISLAND_BOX.contains(p.representative_point())] + tidy
isl = main_island(land_polys)
isl_shell = Polygon(isl.exterior)
inner = unary_union(smooth(isl_shell.buffer(-BEACH_W), 12.0, min_area=400.0))
beach_shape = isl_shell.difference(inner).intersection(isl)
# the breakwater (a long thin bar off the south shore) is all sand: no grass, no trees
bars = [p for p in tidy if p is not isl and 2 * p.area / p.length < 12]
beach_shape = unary_union([beach_shape, *bars])
LAND_R = raster(land_polys)
dist_in = ndimage.distance_transform_edt(LAND_R) * GS


def on_island(a):                             # [kind, polygon, name] that lies on the tidied island
    return isl_shell.buffer(25).contains(a[1].representative_point())


# survey sand, bare earth, dry fields and tiny scraps on the island are not drawn: green ground and one beach
# instead. Mangrove flats close to the island go too (they read as dirt in the water).
HIDE = ("sand", "construction", "farmland", "scrub", "grass")


def hidden(kind, poly):
    if kind == "wetland":                 # small patches only: the big mangrove forest on the mainland stays
        return poly.area < 25000 and isl_shell.distance(poly.representative_point()) < 150
    return kind in HIDE and isl_shell.buffer(25).contains(poly.representative_point())


def area_poly(a):
    return make_valid(Polygon(list(zip(a["r"][0][0::2], a["r"][0][1::2]))))


SCRAP = [a for a in areas if hidden(a[0], a[1])]
areas = [a for a in areas if not hidden(a[0], a[1])]
areas_out = [a for a in areas_out if not hidden(a["k"], area_poly(a))]
print(f"island tidied: area {isl.area/1e4:.0f} ha, scraps not drawn: {len(SCRAP)}")

blocked = raster(osm_foot + road_lines(("footway", "path", "steps"))
                 + [p for k, p, _ in areas if k in ("pool", "parking", "pitch", "pier", "water", "wetland")])
osm_sand = raster([p for k, p, _ in areas if k == "sand"])
beach = raster([beach_shape]) & ~blocked
plots = np.zeros_like(beach)
areas_out = ([{"k": "lawn", "r": poly_rings(q)} for q in polys_of(isl)] + areas_out
             + [{"k": "beach", "r": poly_rings(q)} for q in polys_of(make_valid(beach_shape)) if q.area >= 200])
print(f"beach {beach.sum()*GS*GS/1e4:.1f} ha, areas: {len(areas_out)}")

# ---------------------------------------------------------------- buildings
extra_b = ROOT / "attempts/buildings/out/buildings.geojson"
landmarks_f = ROOT / "attempts/landmarks/out/landmarks.json"
buildings = []  # dict: poly, h, mh, lv, k, name, hs, src, id


def classify(t):
    b = t.get("building", "yes")
    if b in ("apartments", "residential", "house", "detached", "terrace", "dormitory", "bungalow", "semidetached_house"):
        return "residential"
    if b in ("industrial", "warehouse", "manufacture", "factory", "storage_tank", "hangar"):
        return "industrial"
    if b in ("commercial", "retail", "office", "mall", "supermarket", "kiosk"):
        return "commercial"
    if b in ("hotel",) or t.get("tourism") == "hotel":
        return "hotel"
    if b in ("school", "university", "college", "kindergarten") or t.get("amenity") == "school":
        return "school"
    if b in ("roof", "carport", "shed", "hut", "garage", "garages"):
        return "roof"
    if b in ("mosque", "temple", "church", "shrine") or t.get("amenity") == "place_of_worship":
        return "civic"
    return "other"


def osm_height(t, poly, in_core):
    h = num(t.get("height"))
    lv = num(t.get("building:levels"))
    if h:
        return h, lv, "osm_height"
    if lv:
        return lv * FLOOR_H + 1.2, lv, "osm_levels"
    k = classify(t)
    a = poly.area
    rng = random.Random(int(poly.centroid.x * 7 + poly.centroid.y * 13))
    if k == "roof":
        return 4.5, None, "estimate"
    if k == "industrial":
        return (9 if a < 1500 else 13) + rng.random() * 3, None, "estimate"
    if k == "school":
        return 13, 4, "estimate"
    if k == "commercial":
        return 11 + rng.random() * 4, None, "estimate"
    if t.get("building") == "apartments":
        return (95 + rng.random() * 30) if in_core else 40, None, "estimate"
    if a < 60:
        return 4, 1, "estimate"
    if a < 420:
        return 9.5, 3, "estimate"
    return 10 + rng.random() * 4, None, "estimate"


def add_building(poly, h, mh, lv, k, name, hs, src, bid):
    for p in polys_of(poly.intersection(BW)) if not BW.contains(poly) else [poly]:
        if p.area < 6:
            continue
        p = p.simplify(0.12)
        if p.is_empty or p.geom_type != "Polygon" or p.area < 6:
            continue
        buildings.append({"poly": p, "h": float(h), "mh": float(mh or 0), "lv": lv, "k": k, "name": name,
                          "hs": hs, "src": src, "id": bid})


if extra_b.exists():
    gj = json.load(open(extra_b))
    for f in gj["features"]:
        pr = f.get("properties", {})
        g = f.get("geometry")
        if not g or pr.get("footprint_source") == "google_temporal_raster":
            continue  # raster blobs: the shapes are too rough
        try:
            geom = shape(g)
        except Exception:
            continue
        from shapely import transform
        geom = transform(geom, lambda c: np.column_stack([(c[:, 0] - ORIGIN_LON) * MLON, (c[:, 1] - ORIGIN_LAT) * MLAT]))
        geom = make_valid(geom)
        for p in polys_of(geom):
            add_building(p, pr.get("height_m") or 9, pr.get("min_height_m") or 0, pr.get("levels"),
                         pr.get("class") or "other", pr.get("name"), pr.get("height_source") or "?",
                         pr.get("footprint_source") or "?", str(pr.get("id")))
    print(f"buildings from the combined dataset: {len(buildings)}")
else:
    part_polys = []
    for w in ways.values():
        t = w.get("tags", {})
        if "building" not in t and "building:part" not in t:
            continue
        if t.get("building") in ("danger_area", "no") or t.get("location") == "underground":
            continue
        p = way_polygon(w)
        if p is None:
            continue
        c = p.centroid
        in_core = BC.contains(c)
        h, lv, hs = osm_height(t, p, in_core)
        mh = num(t.get("min_height")) or (num(t.get("building:min_level"), 0) or 0) * FLOOR_H
        add_building(p, h, mh, lv, classify(t), t.get("name"), hs, "osm", f"w{w['id']}")
    for r in rels:
        t = r.get("tags", {})
        if t.get("type") != "multipolygon" or "building" not in t:
            continue
        for p in rel_polygons(r):
            h, lv, hs = osm_height(t, p, BC.contains(p.centroid))
            add_building(p, h, 0, lv, classify(t), t.get("name"), hs, "osm", f"r{r['id']}")
    print(f"buildings from OSM: {len(buildings)}")

# landmark overrides (attempts/landmarks/out/landmarks.json): nearest building within 60 m of the landmark point gets name/height
lm_labels = []
if landmarks_f.exists():
    try:
        lms = json.load(open(landmarks_f))
        btree = STRtree([b["poly"] for b in buildings])
        for lm in lms:
            if lm.get("lat") is None or lm.get("lon") is None:
                continue
            x, y = proj(lm["lon"], lm["lat"])
            if lm.get("type") == "place label":
                continue
            nm = re.sub(r"\s*\(.*?\)", "", lm.get("name") or "").split(" / ")[0].strip().strip('"')
            nm = {"Nigella Park": "ZuForestCity", "Royal Malaysian Customs post": "Customs"}.get(nm, nm)
            if BANNED.search(nm) or BANNED.search(str(lm.get("type"))) or lm.get("id") == "intl_school":
                continue
            lm_labels.append({"n": nm, "p": [rnd(x), rnd(y)], "h": lm.get("height_m"),
                              "type": lm.get("type"), "floors": lm.get("floors"),
                              "year": lm.get("year"), "conf": lm.get("confidence"), "id": lm.get("id")})
            pt = Point(x, y)
            idx = btree.nearest(pt)
            if idx is not None and buildings[idx]["poly"].distance(pt) < 25 and lm.get("height_m"):
                b = buildings[idx]
                if b["hs"] in ("estimate", "?", "heuristic") or lm.get("confidence") == "high":
                    b["h"] = float(lm["height_m"])
                    b["hs"] = "landmark"
                if clean(lm.get("name")) and not b["name"]:
                    b["name"] = lm["name"]
                if lm.get("floors"):
                    b["lv"] = lm["floors"]
        print("landmarks merged:", len(lm_labels))
    except Exception as ex:  # noqa
        print("landmarks merge failed:", ex)

# ---------------- remove footprints that stand in water or on the beach, and machine noise on the island
land_all = unary_union(land_polys)
prepare(land_all)
land_in = land_all.buffer(-3.0)
prepare(land_in)
piers = unary_union([p for k, p, _ in areas if k == "pier"]
                    + [LineString(way_pts(w)).buffer(max(num(w["tags"].get("width"), 0) or 0, 4) / 2 + 1)
                       for w in ways.values() if w.get("tags", {}).get("man_made") == "pier" and len(way_pts(w)) >= 2])
isl_zone = isl.buffer(40)
prepare(isl_zone)
removed = Counter()


def grid_frac(mask, poly):
    """Share of the footprint (sample points) that falls on `mask`; 0 outside the island grid."""
    pts = [poly.representative_point().coords[0]] + list(poly.exterior.coords)[:-1]
    n = 0
    for x, y in pts:
        i, j = int((x - GX0) / GS), int((GY1 - y) / GS)
        if 0 <= i < GW and 0 <= j < GH and mask[j, i]:
            n += 1
    return n / len(pts)


s2 = {}  # Sentinel-2 water mask, wide
_bb = json.load(open(TERR / "watermask_wide_5m.json"))["bbox"]
_wm = np.asarray(Image.open(TERR / "watermask_wide_5m.png"))


def in_s2_water(poly):
    c = poly.representative_point()
    i = int((ORIGIN_LON + c.x / MLON - _bb["west"]) / (_bb["east"] - _bb["west"]) * _wm.shape[1])
    j = int((_bb["north"] - (ORIGIN_LAT + c.y / MLAT)) / (_bb["north"] - _bb["south"]) * _wm.shape[0])
    return 0 <= i < _wm.shape[1] and 0 <= j < _wm.shape[0] and _wm[j, i] > 127


crop_circle = Point(BOUNDARY["cx"], BOUNDARY["cn"]).buffer(CROP_R, 64)
kept = []
for b in buildings:
    p = b["poly"]
    c = p.representative_point()
    is_osm = b["src"] in ("osm", "overture_osm")
    if math.dist((c.x, c.y), (BOUNDARY["cx"], BOUNDARY["cn"])) > BOUNDARY["outer"]:
        removed["outside boundary"] += 1
        continue
    on_pier = is_osm and not piers.is_empty and piers.intersects(p)
    if not on_pier:
        if is_osm:
            if p.intersection(land_all).area < 0.6 * p.area:
                removed["in water (OSM)"] += 1
                continue
        elif not land_in.contains(p) or in_s2_water(p):
            removed["in water or on the shore (machine)"] += 1
            continue
    if not is_osm:
        if grid_frac(beach, p) > 0.3:
            removed["on beach (machine)"] += 1
            continue
        if isl_zone.contains(c):
            removed["machine noise on the main island (OSM covers it)"] += 1
            continue
    kept.append(b)
buildings = kept
print("buildings removed:", dict(removed), "kept:", len(buildings))

b_out = []
for b in buildings:
    p = b["poly"]
    c = p.centroid
    d = {"id": b["id"], "r": poly_rings(p), "h": rnd(b["h"]), "k": b["k"], "hs": b["hs"], "s": b["src"],
         "c": 1 if BC.contains(c) else 0}
    if b["mh"]:
        d["mh"] = rnd(b["mh"])
    if b["lv"]:
        d["lv"] = b["lv"]
    if b["name"]:
        d["n"] = b["name"]
    # roof crown for towers: inset block on top (lift core / water tanks)
    if b["h"] >= 45 and p.area > 250:
        ins = p.buffer(-max(2.5, 0.16 * math.sqrt(p.area)), join_style=2)
        ins = max(polys_of(ins), key=lambda q: q.area, default=None)
        if ins is not None and ins.area > 40:
            d["crown"] = {"r": poly_rings(ins.simplify(0.3)), "dh": rnd(4 + (hash(b["id"]) % 30) / 10)}
    elif b["h"] < 16 and b["k"] in ("residential", "other", "civic", "school") and 45 < p.area < 1200 and not b["mh"]:
        mr = p.minimum_rotated_rectangle
        cs = list(mr.exterior.coords)
        short = min(math.dist(cs[0], cs[1]), math.dist(cs[1], cs[2]))
        dd = max(1.0, min(4.5, short * 0.32))
        ins = max(polys_of(p.buffer(-dd, join_style=2)), key=lambda q: q.area, default=None)
        if ins is not None and ins.area > 3 and len(ins.interiors) == 0 and len(p.interiors) == 0:
            d["hip"] = {"r": poly_rings(ins.simplify(0.25)), "dh": rnd(min(3.4, dd * 0.8))}
    b_out.append(d)
# ---------------- researched overrides (attempts/landmarks/out/landmarks.json: sources and confidence there)
import re
OV = {
    885099833: dict(h=180, lv=45, n="Carnelian Tower", st="carnelian", k="commercial"),
    885099830: dict(h=18, n="Carnelian Tower podium", st="ribbon", k="commercial"),
    1479241635: dict(h=36, lv=10, n="Forest City Marina Hotel", st="hotel", k="hotel"),
    1479235792: dict(h=95, lv=30, n="Kylin Apartments", k="residential"),
    443491655: dict(h=14, lv=2, n="Forest City Sales Gallery", st="gallery", k="commercial"),
    549537040: dict(h=11, lv=2, n="Coastal Commercial Street", st="ribbon", k="commercial"),
    549537017: dict(h=18, lv=4, st="ribbon", k="other"),
    549537016: dict(h=18, lv=4, k="other", st="ribbon"),
    1044334448: dict(h=14, lv=3, k="other", st="ribbon"),
    549537054: dict(h=70, lv=22, n="Cerulean Bay", k="residential"),
    549537055: dict(h=70, lv=22, n="Cerulean Bay", k="residential"),
    549537058: dict(h=70, lv=22, n="Cerulean Bay", k="residential"),
    549537059: dict(h=101, lv=32, n="Cerulean Bay", k="residential"),
}
for w in (936677678, 936677679, 936677680, 936677692, 936677693, 936677694, 936677696, 936677697, 936677698):
    OV[w] = dict(h=128, lv=40, n="Ataraxia Park 4", k="residential")
applied = 0
for d in b_out:
    if d.get("n") == "Marina Hotel":      # stepped OSM building parts of the hotel
        d["st"] = "ribbon"
        d["k"] = "hotel"
        d.pop("hip", None)
        d.pop("crown", None)
    m = re.search(r"w(\d+)$", str(d["id"]))
    o = OV.get(int(m.group(1))) if m else None
    cx = sum(d["r"][0][0::2]) / (len(d["r"][0]) // 2)
    cy = sum(d["r"][0][1::2]) / (len(d["r"][0]) // 2)
    island = d["c"] and cy < 1050 and -2000 < cx < 1000   # Island 1 (north edge ~1.3455 N)
    if island and d["h"] < 16 and not o:
        d["st"] = "villa"
        d.pop("hip", None)
    if o:
        applied += 1
        d.update(o)
        d["hs"] = "landmark"
        d.pop("hip", None)
        if o.get("st"):
            d.pop("crown", None)
        elif d["h"] >= 45 and "crown" not in d:
            p = Polygon(list(zip(d["r"][0][0::2], d["r"][0][1::2])))
            ins = max(polys_of(p.buffer(-max(2.5, 0.16 * math.sqrt(p.area)), join_style=2)), key=lambda q: q.area, default=None)
            if ins is not None and ins.area > 40:
                d["crown"] = {"r": poly_rings(ins.simplify(0.3)), "dh": 5.0}
print("landmark overrides applied:", applied, "of", len(OV))
b_out.sort(key=lambda d: -d["h"])

# ---------------- hover names and block letters
# official = OSM addr:street + addr:housenumber on that footprint (partly cross-checked on Google Maps)
# assigned = made here, stable (sorted by position)
CLINIC_BLOCK = ("Starview Bay", "B4")  # Google Maps listing "Klinik 1 Hope Forest City": Starview Bay, Block B4
CLINIC_POINT = proj(103.5932797, 1.3416028)


def way_id(d):
    m = re.search(r"w(\d+)$", str(d["id"]))
    return int(m.group(1)) if m else None


def shp(d):
    r = d["r"][0]
    return Polygon(list(zip(r[0::2], r[1::2])))


def mid(d):
    c = shp(d).centroid
    return (c.x, c.y)


def set_label(d, label, blk, src="assigned"):
    d["label"], d["n"] = label, label
    d["blk"], d["blkSrc"] = str(blk), src


def letters(i):
    return chr(65 + i) if i < 26 else "A" + chr(65 + i - 26)


FIXED = {885099833: ("Carnelian Tower", "A"), 885099830: ("Carnelian Podium", "P"),
         443491655: ("Sales Gallery", "A"), 549537040: ("Coastal Commercial Street", "A"),
         1041681087: ("Service Center", "A"), 443491653: ("Transport Hub", "A"), 443491654: ("Transport Hub", "B"),
         549537017: ("North Court", "A"), 549537016: ("North Court", "B"), 1044334448: ("North Court", "C"),
         1041681074: ("North Pavilion", "A"), 1442733937: ("Beach Pavilion", "A"), 1442736469: ("Beach Pavilion", "B"),
         1279815116: ("Garden Pavilion", "A"), 1298557924: ("Customs", "A")}
villas, hotel, rest = [], [], []
anise = next((p for k, p, n in areas if n == "Anise Pearl"), None)
for d in b_out:
    wid = way_id(d)
    t = ways.get(wid, {}).get("tags", {}) if wid else {}
    c = shp(d).representative_point()
    if d.get("n") and BANNED.search(d["n"]):
        d.pop("n")
    if d["k"] == "school":
        d["k"] = "other"
    if wid in FIXED:
        set_label(d, *FIXED[wid])
        continue
    if not isl_zone.contains(c):
        continue
    street, no = t.get("addr:street"), t.get("addr:housenumber")
    if street and no:
        if (street, no) == CLINIC_BLOCK:
            set_label(d, "Longevity Clinic", no, "official")
        else:
            set_label(d, "ZuForestCity" if street == "Nigella Park" else street, no, "official")
    elif d.get("n") == "Marina Hotel":
        hotel.append(d)
    elif (anise is not None and anise.buffer(15).contains(c)) or t.get("addr:neighbourhood") == "Anise Pearl":
        villas.append(d)
    else:
        rest.append(d)


def groups_of(items, gap):
    u = unary_union([shp(d).buffer(gap) for d in items])
    gs = polys_of(u)
    gs.sort(key=lambda g: (-round(g.centroid.y / 90), g.centroid.x))  # north to south, west to east
    out = [[] for _ in gs]
    for d in items:
        pt = shp(d).representative_point()
        out[min(range(len(gs)), key=lambda i: gs[i].distance(pt))].append(d)
    return [g for g in out if g]


if villas:  # one letter per villa row / court, numbers walk along the row from its west end
    rows = groups_of(villas, 8.0)
    big = [g for g in rows if len(g) >= 4]
    for g in rows:  # a lone footprint joins the closest row
        if len(g) < 4:
            for d in g:
                min(big, key=lambda q: min(math.dist(mid(d), mid(o)) for o in q)).append(d)
    for gi, g in enumerate(big):
        todo = sorted(g, key=lambda d: (mid(d)[0], -mid(d)[1]))
        cur = todo.pop(0)
        order = [cur]
        while todo:
            cur = min(todo, key=lambda d: math.dist(mid(d), mid(order[-1])))
            todo.remove(cur)
            order.append(cur)
        for i, d in enumerate(order):
            set_label(d, "Anise Pearl", f"{letters(gi)}{i + 1}")
if hotel:  # stacked OSM building parts of one wing share one letter
    for gi, g in enumerate(groups_of(hotel, 0.5)):
        for d in g:
            set_label(d, "Marina Hotel", letters(gi))
if rest:  # anything new in OSM: name of the nearest named building
    named = [d for d in b_out if "label" in d]
    for i, d in enumerate(sorted(rest, key=mid)):
        near = min(named, key=lambda q: math.dist(mid(q), mid(d)))
        set_label(d, near["label"], f"X{i + 1}")
bad = [d["label"] for d in b_out if "label" in d and BANNED.search(d["label"])]
assert not bad, bad
labelled = [d for d in b_out if "label" in d]
print("labelled:", len(labelled), dict(Counter(d["blkSrc"] for d in labelled)), "fallback:", len(rest))
print("  by label:", dict(Counter(d["label"] for d in labelled)))

# ---------------- pins: the only map tags of the public page


def block(label, blk):
    found = [d for d in b_out if d.get("label") == label and d.get("blk") == blk]
    assert found, (label, blk)
    return found


clinic = next(d for d in b_out if d.get("label") == "Longevity Clinic")
nomad_b = block("ZuForestCity", "B")
cowork = block("Starview Bay", "A1")
hotel_parts = block("Marina Hotel", "A")
# the hotel has two halves: the gym is in the lower, southern one (curved wing and ring)
GYM_WAYS = {550242648, 549537041, 550242647}
gym = [d for d in hotel_parts if way_id(d) in GYM_WAYS]
assert len(gym) == len(GYM_WAYS), [way_id(d) for d in gym]
for d in hotel_parts:
    if d in gym:
        d["st"] = "ribbon"      # low steps of the hotel were styled as villas
        d.pop("hip", None)
    else:
        set_label(d, "Marina Hotel", "B", d["blkSrc"])
gym_top = max(gym, key=lambda d: d["h"])   # the tag stands on its highest roof
hub_a = block("Transport Hub", "A")       # the tag stands on one block, not between the two
# the hover card shows the same name as the tag (as for the clinic and ZuForestCity)
for d in hub_a + block("Transport Hub", "B"):
    set_label(d, "Transportation Hub", d["blk"], d["blkSrc"])
for d in cowork:
    set_label(d, "24/7 Coworking", "A1", d["blkSrc"])
for d in gym:
    set_label(d, "Gym & Wellness", "A", d["blkSrc"])


def pin(n, ds, kind, **kw):
    pts = [mid(d) for d in ds]
    return {"n": n, "p": [rnd(sum(q[0] for q in pts) / len(pts)), rnd(sum(q[1] for q in pts) / len(pts))],
            "h": max(d["h"] for d in ds), "kind": kind, **kw}


pins = [pin("Transportation Hub", hub_a, "transport", sub="Block A"),
        pin("Longevity Clinic", [clinic], "clinic", sub="Block B4", at=[rnd(v) for v in CLINIC_POINT]),
        pin("ZuForestCity", nomad_b, "hub", sub="Block B"),
        pin("24/7 Coworking", cowork, "cowork", sub="Block A1"),
        pin("Gym & Wellness", [gym_top], "gym", sub="Block A")]
# the curved wing's centre can fall beside its roof: use a point that is inside the footprint
pt = shp(gym_top).representative_point()
pins[-1]["p"] = [rnd(pt.x), rnd(pt.y)]
print("pins:", pins)
# only buildings on the main island answer the pointer
island_zone = isl_shell.buffer(25)
for d in b_out:
    if island_zone.contains(shp(d).representative_point()):
        d["isl"] = 1
print("buildings on the island:", sum(1 for d in b_out if d.get("isl")))
print("buildings out:", len(b_out), "tallest:", [(d.get("n"), d["h"], d["hs"]) for d in b_out[:6]])

# ---------------------------------------------------------------- line features
lines = []
for w in ways.values():
    t = w.get("tags", {})
    k = None
    if t.get("barrier") == "hedge":
        k = "hedge"
    elif t.get("natural") == "tree_row":
        k = "tree_row"
    elif t.get("man_made") == "pier":
        k = "pier"
    elif t.get("barrier") in ("fence", "wall"):
        k = "fence"
    elif t.get("power") == "line":
        k = "power"
    if not k:
        continue
    pts = way_pts(w)
    if len(pts) < 2:
        continue
    if k == "pier" and pts[0] == pts[-1] and len(pts) > 3:
        continue  # area piers are in areas
    for seg in lines_of(LineString(pts).intersection(BW)):
        if seg.length > 1:
            lines.append({"k": k, "p": flat(seg.coords), "w": num(t.get("width"), 0) or 0})
print("lines:", len(lines))

# ---------------------------------------------------------------- labels
labels = []
for e in els:
    t = e.get("tags")
    if not t or "name" not in t:
        continue
    kind = None
    if "place" in t:
        kind = "place:" + t["place"]
    elif t.get("tourism") in ("hotel", "attraction", "theme_park"):
        kind = "poi:" + t["tourism"]
    elif t.get("amenity") in ("ferry_terminal", "place_of_worship", "customs"):
        kind = "poi:" + t["amenity"]
    elif t.get("leisure") in ("golf_course", "marina", "water_park", "park"):
        kind = "poi:" + t["leisure"]
    elif t.get("building") and t.get("name"):
        kind = "building"
    elif t.get("man_made") == "bridge" or (t.get("bridge") == "yes" and t.get("highway") in ("motorway", "trunk")):
        kind = "bridge"
    if not kind:
        continue
    if e["type"] == "node":
        x, y = proj(e["lon"], e["lat"])
    elif e["type"] == "way":
        pts = way_pts(e)
        if not pts:
            continue
        x = sum(p[0] for p in pts) / len(pts)
        y = sum(p[1] for p in pts) / len(pts)
    else:
        continue
    if not BW.contains(Point(x, y)):
        continue
    nm = t.get("name:en") or t["name"]
    if BANNED.search(nm) or BANNED.search(t["name"]) or t.get("amenity") == "school" or t.get("office") == "coworking":
        continue
    nm = {"Nigella Park": "ZuForestCity", "Jabatan Kastam Diraja Malaysia": "Customs"}.get(nm, nm)
    labels.append({"n": nm, "k": kind, "p": [rnd(x), rnd(y)]})
seen = set()
labels = [l for l in labels if not ((l["n"], l["k"]) in seen or seen.add((l["n"], l["k"])))]
labels = [l for l in labels if not any(math.dist(l["p"], m["p"]) < (260 if m["n"].split()[:2] == l["n"].split()[:2] else 90) for m in lm_labels)]
print("labels:", len(labels))

# ---------------------------------------------------------------- trees
rng = np.random.default_rng(7)
bunion = unary_union([b["poly"].buffer(1.5) for b in buildings])
prepare(bunion)
core_roads = [LineString(list(zip(r["p"][0::2], r["p"][1::2]))) for r in roads]
road_union = unary_union([l.buffer(r["w"] / 2 + 0.8, cap_style=2) for l, r in zip(core_roads, roads)
                          if r["k"] not in ("footway", "path", "steps")])
prepare(road_union)
land_u = unary_union(land_polys)
prepare(land_u)
trees = []  # x, y, scale, type   type: 0 broadleaf, 1 palm, 2 mangrove/shrub, 3 oil palm


def scatter(poly, density, ttype, smin, smax, cap=60000, avoid=True, need_land=True):
    minx, miny, maxx, maxy = poly.bounds
    n = int(min(cap, poly.area * density))
    if n <= 0:
        return
    prepare(poly)
    made = 0
    tries = 0
    while made < n and tries < 6:
        m = int((n - made) * (BW.area and (maxx - minx) * (maxy - miny) / max(poly.area, 1)) * 1.15) + 8
        m = min(m, 400000)
        xs = rng.uniform(minx, maxx, m)
        ys = rng.uniform(miny, maxy, m)
        import shapely
        pts = shapely.points(xs, ys)
        ok = shapely.contains(poly, pts)
        if avoid:
            ok &= ~shapely.contains(bunion, pts)
            ok &= ~shapely.contains(road_union, pts)
        if need_land:
            ok &= shapely.contains(land_u, pts)
        for x, y in zip(xs[ok][: n - made], ys[ok][: n - made]):
            trees.append((x, y, rng.uniform(smin, smax), ttype))
        made += int(min(ok.sum(), n - made))
        tries += 1


def grid(poly, spacing, ttype, smin, smax):
    import shapely
    minx, miny, maxx, maxy = poly.bounds
    xs = np.arange(minx, maxx, spacing)
    ys = np.arange(miny, maxy, spacing * 0.866)
    gx, gy = np.meshgrid(xs, ys)
    gx = gx + (np.arange(len(ys))[:, None] % 2) * spacing * 0.5
    gx = gx.ravel() + rng.normal(0, 0.5, gx.size)
    gy = gy.ravel() + rng.normal(0, 0.5, gy.size)
    pts = shapely.points(gx, gy)
    prepare(poly)
    ok = shapely.contains(poly, pts) & ~shapely.contains(road_union, pts) & ~shapely.contains(bunion, pts) & shapely.contains(land_u, pts)
    for x, y in zip(gx[ok], gy[ok]):
        trees.append((x, y, rng.uniform(smin, smax), ttype))


for a in areas:
    k, p, _ = a
    p = p.intersection(BW)
    if p.is_empty:
        continue
    for pp in polys_of(p):
        if k == "forest":
            scatter(pp, 1 / 70, 0, 0.8, 1.5)
        elif k == "scrub":
            scatter(pp, 1 / 90, 2, 0.6, 1.1)
        elif k == "wetland":
            scatter(pp, 1 / 110, 2, 0.8, 1.6, avoid=False, need_land=False)
        elif k == "orchard":
            grid(pp, 11.0, 3, 0.85, 1.15)
        elif k in ("park", "golf"):
            scatter(pp, 1 / 500, 0, 0.8, 1.4)
        elif k == "grass":
            scatter(pp, 1 / 900, 0, 0.7, 1.2)
        elif k == "residential":
            scatter(pp, 1 / 450, 0 if rng.random() < 0.6 else 1, 0.7, 1.2)

# boulevard palms + street trees along roads in CORE
for l, r in zip(core_roads, roads):
    if r["k"] not in ("primary", "secondary", "tertiary", "residential", "unclassified") or r["b"] or r["t"]:
        continue
    if not BC.intersects(l):
        continue
    step = 14.0
    off = r["w"] / 2 + 2.6
    n = int(l.length / step)
    for i in range(n):
        d = (i + 0.5) * step
        p0 = l.interpolate(d)
        p1 = l.interpolate(min(d + 1.0, l.length))
        dx, dy = p1.x - p0.x, p1.y - p0.y
        L = math.hypot(dx, dy) or 1
        for s in (-1, 1):
            x, y = p0.x - dy / L * off * s, p0.y + dx / L * off * s
            pt = Point(x, y)
            if bunion.contains(pt) or road_union.contains(pt) or not land_u.contains(pt):
                continue
            trees.append((x, y, rng.uniform(0.85, 1.2), 1 if r["k"] in ("primary", "secondary", "tertiary") else 0))
for ln in lines:
    if ln["k"] != "tree_row":
        continue
    l = LineString(list(zip(ln["p"][0::2], ln["p"][1::2])))
    for i in range(int(l.length / 8) + 1):
        p0 = l.interpolate(i * 8)
        trees.append((p0.x, p0.y, rng.uniform(0.8, 1.2), 0))
for e in els:
    if e["type"] == "node" and e.get("tags", {}).get("natural") == "tree":
        x, y = proj(e["lon"], e["lat"])
        if BW.contains(Point(x, y)):
            trees.append((x, y, 1.0, 0))
# Island 1 is densely landscaped: gardens between towers
isl_box = box(-2100, -550, 1150, 1100)
island_land = unary_union([p for p in land_polys if isl_box.contains(p.representative_point())])
if not island_land.is_empty:
    bare = unary_union([p for k, p, _ in areas if k in ("sand", "pitch", "pool", "parking", "construction", "pier", "water")])
    garden = island_land.buffer(-6).difference(bare)
    for pp in polys_of(make_valid(garden)):
        if pp.area > 200:
            first_new = len(trees)
            scatter(pp, 1 / 120, 0, 0.5, 1.05)
            scatter(pp, 1 / 170, 1, 0.75, 1.2)       # plenty of palms: a tropical island
            # keep trees only inside noisy clumps (a few stay solitary)
            kept = []
            for x, y, sc, tt in trees[first_new:]:
                v = (math.sin(x / 23.0 + 1.7 * math.sin(y / 41.0)) + math.sin(y / 29.0 + 1.3 * math.sin(x / 37.0)))
                if v > 0.35 or rng.random() < 0.07:
                    kept.append((x, y, sc * (1.0 + 0.12 * max(0.0, v - 1.0)), tt))
            trees[first_new:] = kept

# no tree on beach or bare sand (2 m margin) ...
sandy = beach | plots | osm_sand | raster([p for k, p, _ in areas if k == "construction"])
no_tree = ndimage.binary_dilation(sandy, iterations=1)
tr = np.array(trees, dtype=np.float64).reshape(-1, 4)


def on_grid(mask, xy):
    i = ((xy[:, 0] - GX0) // GS).astype(int)
    j = ((GY1 - xy[:, 1]) // GS).astype(int)
    ok = (i >= 0) & (i < GW) & (j >= 0) & (j < GH)
    out = np.zeros(len(xy), bool)
    out[ok] = mask[j[ok], i[ok]]
    return out


import shapely
n0 = len(tr)
tr = tr[~on_grid(no_tree, tr[:, :2])]
sand_other = unary_union([p.buffer(0.5) for p in [p for k, p, _ in areas if k == "sand"] + polys_of(make_valid(beach_shape))])
prepare(sand_other)
tr = tr[~shapely.contains_xy(sand_other, tr[:, 0], tr[:, 1])]
# ... only mangroves may stand off the land polygons
tr = tr[(tr[:, 3] == 2) | shapely.contains_xy(land_u, tr[:, 0], tr[:, 1])]
print(f"trees removed from sand / water: {n0 - len(tr)}")

# palm belt BEHIND the beach: 3..24 m inland of the sand edge
near_beach = ndimage.distance_transform_edt(~beach) * GS
belt = LAND_R & ~no_tree & ~blocked & (near_beach >= 3) & (near_beach <= 24) & (dist_in >= 14) & raster([isl])
jj, ii = np.nonzero(belt)
pick = rng.choice(len(ii), size=int(belt.sum() * GS * GS / 55), replace=False)
palms = np.column_stack([GX0 + (ii[pick] + rng.uniform(0, 1, len(pick))) * GS,
                         GY1 - (jj[pick] + rng.uniform(0, 1, len(pick))) * GS,
                         rng.uniform(0.8, 1.2, len(pick)), np.ones(len(pick))])
palms = palms[shapely.contains_xy(land_u, palms[:, 0], palms[:, 1]) & ~on_grid(no_tree, palms[:, :2])
              & ~shapely.contains_xy(bunion, palms[:, 0], palms[:, 1]) & ~shapely.contains_xy(sand_other, palms[:, 0], palms[:, 1])]
print(f"palm belt behind the beach: {len(palms)} palms")
tr = np.vstack([tr, palms])
tr = tr[np.hypot(tr[:, 0] - BOUNDARY["cx"], tr[:, 1] - BOUNDARY["cn"]) <= BOUNDARY["outer"]]
tr = tr.astype(np.float32)
tr.tofile(OUT / "trees.bin")
print("trees:", len(tr), {int(t): int((tr[:, 3] == t).sum()) for t in np.unique(tr[:, 3])} if len(tr) else {})


# ---------------------------------------------------------------- crop to the boundary
land_polys = [q for p in land_polys for q in polys_of(p.intersection(crop_circle)) if q.area > 30]


def crop_areas(items):
    out = []
    for a in items:
        p = Polygon(list(zip(a["r"][0][0::2], a["r"][0][1::2])),
                    [list(zip(h[0::2], h[1::2])) for h in a["r"][1:]])
        if crop_circle.contains(p):
            out.append(a)
            continue
        for q in polys_of(make_valid(p).intersection(crop_circle)):
            if q.area > 4:
                out.append({**a, "r": poly_rings(q)})
    return out


def crop_lines(items):
    out = []
    for r in items:
        ln = LineString(list(zip(r["p"][0::2], r["p"][1::2])))
        if crop_circle.contains(ln):
            out.append(r)
            continue
        for seg in lines_of(ln.intersection(crop_circle)):
            if seg.length > 1:
                out.append({**r, "p": flat(seg.coords)})
    return out


def inside(items):
    return [i for i in items if math.dist(i["p"], (BOUNDARY["cx"], BOUNDARY["cn"])) <= BOUNDARY["outer"]]


areas_out = crop_areas(areas_out)
roads, rails, lines = crop_lines(roads), crop_lines(rails), crop_lines(lines)
labels, lm_labels = inside(labels), inside(lm_labels)
print(f"cropped to r={BOUNDARY['outer']}: land {len(land_polys)}, areas {len(areas_out)}, roads {len(roads)}, labels {len(labels)}")

# ---------------------------------------------------------------- SDF rasters
def sdf(rect, width, name):
    x0, y0, x1, y1 = rect
    height = int(round(width * (y1 - y0) / (x1 - x0)))
    sx, sy = width / (x1 - x0), height / (y1 - y0)
    img = Image.new("L", (width, height), 0)
    dr = ImageDraw.Draw(img)

    def px(c):
        return [((x - x0) * sx, (y1 - y) * sy) for x, y in c]
    for p in land_polys:
        dr.polygon(px(p.exterior.coords), fill=255)
        for i in p.interiors:
            dr.polygon(px(i.coords), fill=0)
    mask = np.asarray(img) > 127
    dist = ndimage.distance_transform_edt(~mask) / sx  # metres from land (0 on land)
    dland = ndimage.distance_transform_edt(mask) / sx  # metres from water (0 in water)
    r = np.clip(dist / 320.0 * 255, 0, 255).astype(np.uint8)
    g = np.clip(dland / 80.0 * 255, 0, 255).astype(np.uint8)
    Image.merge("RGB", [Image.fromarray(r), Image.fromarray(g), Image.fromarray((mask * 255).astype(np.uint8))]).save(OUT / name)
    return [width, height]


sdf_w = sdf(WIDE_M, 2048, "sdf_wide.png")
sdf_c = sdf(CORE_M, 2048, "sdf_core.png")

# ---------------------------------------------------------------- terrain relief (DEM)
terrain_meta = None
dem_f = ROOT / "attempts/terrain-imagery/out/dem_wide.f32"
if dem_f.exists():
    dj = json.load(open(dem_f.with_suffix(".json")))
    dem = np.fromfile(dem_f, dtype="<f4").reshape(dj["height"], dj["width"])
    sm = ndimage.gaussian_filter(dem.astype(np.float64), 2.0)[::2, ::2]
    relief = np.clip(sm - 4.0, 0, None)        # metres above the coastal platform
    (relief * 10).round().astype("<u2").tofile(OUT / "terrain.bin")
    terrain_meta = {"w": int(relief.shape[1]), "h": int(relief.shape[0]), "rect": [rnd(v) for v in WIDE_M],
                    "unit": 0.1, "max": float(relief.max())}
    print("terrain:", terrain_meta)

# ---------------------------------------------------------------- planned islands + open-licensed photo points
planned = []
zf = ROOT / "attempts/landmarks/out/zones.geojson"
if zf.exists():
    for f in json.load(open(zf))["features"]:
        pr = f.get("properties", {})
        if pr.get("zone_type") != "planned_island_outline":
            continue
        g = shape(f["geometry"])
        for pp in polys_of(g):
            q = Polygon([proj(x, y) for x, y in pp.exterior.coords]).intersection(crop_circle)
            for qq in polys_of(q):
                planned.append({"n": pr.get("name"), "p": flat(qq.exterior.coords)})
photos = []
pf = ROOT / "attempts/landmarks/out/photos.json"
if pf.exists():
    plist = json.load(open(pf))
    pdir = ROOT / "public/photos"
    pdir.mkdir(exist_ok=True)
    for ph in plist:
        if ph.get("lat") is None or ph.get("use") == "reference_only":
            continue
        x, y = proj(ph["lon"], ph["lat"])
        src = ROOT / "attempts/landmarks/out" / ph["file"]
        if not crop_circle.contains(Point(x, y)) or not src.exists() or BANNED.search(str(ph.get("title"))):
            continue
        dst = pdir / src.name
        if not dst.exists():
            im = Image.open(src).convert("RGB")
            im.thumbnail((1280, 1280))
            im.save(dst, quality=82)
        photos.append({"p": [rnd(x), rnd(y)], "f": "photos/" + src.name, "t": ph.get("title", "").replace("File:", ""),
                       "a": ph.get("attribution"), "l": ph.get("licence"), "u": ph.get("source_url")})
print("planned outlines:", len(planned), "photo points:", len(photos))

# ---------------------------------------------------------------- write
scene = {
    "meta": {
        "origin": {"lat": ORIGIN_LAT, "lon": ORIGIN_LON, "mPerDegLat": MLAT, "mPerDegLon": MLON},
        "wide": {"bbox": WIDE, "rect": [rnd(v) for v in WIDE_M]},
        "core": {"bbox": CORE, "rect": [rnd(v) for v in CORE_M]},
        "osm_timestamp": osm.get("osm3s", {}).get("timestamp_osm_base"),
        "building_source": "combined" if extra_b.exists() else "osm",
        "terrain": terrain_meta,
        "boundary": BOUNDARY,
        "sdf": {"wide": sdf_w, "core": sdf_c, "waterRange": 320, "landRange": 80},
        "counts": {"buildings": len(b_out), "roads": len(roads), "areas": len(areas_out), "trees": int(len(tr))},
    },
    "pins": pins,
    "land": [{"r": poly_rings(p), **({"shore": "sand"} if ISLAND_BOX.contains(p.representative_point()) else {})} for p in land_polys],
    "areas": areas_out,
    "roads": roads,
    "rails": rails,
    "buildings": b_out,
    "lines": lines,
    "labels": labels,
    "landmarks": lm_labels,
    "planned": planned,
    "photos": photos,
}
hit = BANNED.search(json.dumps(scene, ensure_ascii=False))
assert not hit, json.dumps(scene, ensure_ascii=False)[max(0, hit.start() - 80):hit.end() + 80]
with open(OUT / "scene.json.tmp", "w") as f:
    json.dump(scene, f, separators=(",", ":"))
(OUT / "scene.json.tmp").replace(OUT / "scene.json")
print(f"scene.json {(OUT/'scene.json').stat().st_size/1e6:.1f} MB, total {time.time()-t0:.1f}s")
