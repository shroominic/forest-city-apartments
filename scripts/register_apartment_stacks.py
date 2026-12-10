# /// script
# requires-python = ">=3.10"
# dependencies = ["pymupdf==2.2", "shapely==2.2.0"]
# ///
"""Reproduce stack-positions.json from the Country Garden Pacificview brochure.

Run: uv run scripts/register_apartment_stacks.py /path/to/brochure.pdf

Page 2 gives every typical-floor stack a two-digit label. The calibration below
uses the white vector circle immediately preceding each pair of digit outlines.
The ordered path IDs select the markers. The decoder checks the printed digits
again on every run. The PDF stays external. Its URL is in published-plates.json.

Each similarity transform was fitted with north up and no reflection. The
centroids of other blocks in the same estate gave the initial rotation and
scale. A fit then maximized intersection over union of the coloured diagram's
convex hull and the mapped footprint hull. Three 21-stack plates needed a
whole-plate translation of less than one metre to keep every marker inside.
The final checks require a complete set of numbered markers and containment
in the mapped footprint. The 27 retained hull fits overlap by at least 93%.
Other blocks use their individual brochure counts. Their source outlines or
individual number labels are raster artwork on this page.

Visual checks: Ataraxia Park 2 C has 01 at the northeast end, 09–11 across the
south end, and 19 beside 01. Ataraxia Park 4 F has only three numbered arms:
01 southeast, 02 southwest and 03 north. These are typical-floor positions.
"""

import hashlib
import json
from math import dist
from pathlib import Path
import sys

import pymupdf
from shapely import Point, Polygon

ROOT = Path(__file__).resolve().parents[1]
SOURCE_SHA256 = "8e67886aa256bb06c728f4c8a90fa291dc0f37f2dae491e4e550b1b89695caef"
# PDF X increases east and Y increases south. Negate Y before applying
# world = A * page + B. World coordinates are east + north*j, in metres.
# OSM way: (A, B, PDF marker path numbers in printed stack order).
CALIBRATION = {
    # Ataraxia Park 1, block A (96.7% hull overlap)
    "osm:w936677682": (1.596882371050+0.025111067966j, -1995.712907296384+820.023404877537j,
        [634, 631, 628, 625, 622, 619, 616, 613]),
    # Ataraxia Park 1, block B (96.6% hull overlap)
    "osm:w936677683": (1.605692707161-0.055801709837j, -1989.556284597529+855.641437597409j,
        [225, 222, 219, 216, 213, 210, 207, 204]),
    # Ataraxia Park 1, block C (96.6% hull overlap)
    "osm:w936677684": (1.618875988574+0.067262034338j, -2037.701119760946+820.742665450594j,
        [296, 293, 290, 287, 284, 281, 278, 275]),
    # Ataraxia Park 1, block D (96.6% hull overlap)
    "osm:w936677685": (1.611670998710-0.127014527525j, -1986.274722030634+894.383578368438j,
        [367, 364, 361, 358, 355, 352, 349, 346]),
    # Ataraxia Park 1, block E (96.9% hull overlap)
    "osm:w936677687": (1.352414650512+0.015381548423j, -1921.206232354137+758.960768006991j,
        [537, 540, 543, 546, 549, 552, 534, 555, 558, 561, 564, 567, 570, 573, 576, 579]),
    # Ataraxia Park 1, block F (96.8% hull overlap)
    "osm:w936677686": (1.430400895045-0.038137168584j, -1937.575707172406+807.831890992527j,
        [451, 454, 457, 460, 463, 466, 448, 469, 472, 475, 478, 481, 484, 487, 490, 493]),
    # Ataraxia Park 1, block G (96.9% hull overlap)
    "osm:w936677690": (1.402877376706-0.030288606510j, -1924.193429584228+796.789517544035j,
        [114, 117, 120, 123, 126, 129, 132, 135, 138, 141, 144, 147, 150, 153, 156, 159, 162, 165, 168]),
    # Ataraxia Park 2, block A (95.2% hull overlap)
    "osm:w936677674": (1.403732876094-0.039161816834j, -1923.691881912716+787.629192972593j,
        [1393, 1390, 1387, 1384, 1381, 1378, 1375, 1372, 1369, 1364, 1396, 1399]),
    # Ataraxia Park 2, block B (96.7% hull overlap)
    "osm:w936677695": (1.419843315711-0.054196955795j, -1923.367244417060+800.636359419511j,
        [1724, 1753, 1750, 1747, 1744, 1741, 1738, 1735, 1732, 1727, 1762, 1765, 1759, 1756]),
    # Ataraxia Park 2, block C (96.1% hull overlap)
    "osm:w936677675": (1.306118185860-0.081733261438j, -1877.281505985453+771.320386817814j,
        [2528, 2507, 2510, 2513, 2516, 2519, 2522, 2525, 2474, 2477, 2480, 2483, 2486, 2489, 2492, 2495, 2498, 2501, 2504]),
    # Ataraxia Park 2, block D (96.9% hull overlap)
    "osm:w936677676": (1.309756354616-0.052256633901j, -1881.229782183649+761.720998839014j,
        [2625, 4998, 2607, 2610, 2613, 2616, 2619, 2622, 2574, 2577, 2580, 2583, 2586, 2589, 2592, 2595, 2598, 2601, 2604]),
    # Ataraxia Park 2, block E (95.4% hull overlap)
    "osm:w936677681": (1.291169904652-0.057220098538j, -1868.309596203492+756.657200737848j,
        [1328, 1325, 1322, 1319, 1316, 1313, 1310, 1307, 1304, 1287, 1358, 1361, 1355, 1352, 1349, 1346, 1343, 1340, 1337, 1334, 1331]),
    # Ataraxia Park 2, block F (98.6% hull overlap)
    "osm:w936677677": (1.398233376183+0.027591753272j, -1943.286544511081+761.525094774130j,
        [1473, 1452, 1455, 1458, 1461, 1464, 1467, 1470, 1419, 1422, 1425, 1428, 1431, 1434, 1437, 1440, 1443, 1446, 1449]),
    # Ataraxia Park 3, block A (96.8% hull overlap)
    "osm:w936677691": (1.388286440825+0.009131543767j, -1936.580337698387+767.657131803968j,
        [674, 677, 680, 683, 686, 689, 692, 695, 698, 701, 704, 707, 710, 713, 716, 719, 722, 725, 728]),
    # Ataraxia Park 3, block B (96.7% hull overlap)
    "osm:w936677688": (1.284953426412-0.018613416623j, -1861.603732353451+734.202451745999j,
        [1010, 1013, 1016, 1019, 1022, 1025, 1007, 1028, 1031, 1034, 1037, 1040, 1043, 1046, 1049, 1052]),
    # Ataraxia Park 3, block C (93.5% hull overlap)
    "osm:w936677704": (1.533001292473-0.057237153322j, -1996.092533150915+886.871392716153j,
        [864, 861, 858, 855, 876, 873, 870, 867]),
    # Ataraxia Park 3, block D (93.5% hull overlap)
    "osm:w936677705": (1.471829214316-0.054205931977j, -1959.334881153715+860.824461212766j,
        [814, 811, 808, 805, 826, 823, 820, 817]),
    # Ataraxia Park 3, block E (96.6% hull overlap)
    "osm:w936677689": (1.225365318367+0.038730705765j, -1849.372407625397+658.116919470602j,
        [924, 927, 930, 933, 936, 939, 921, 942, 945, 948, 951, 954, 957, 960, 963, 966]),
    # Ataraxia Park 4, block A (98.7% hull overlap)
    "osm:w936677678": (1.359587902578+0.004742645510j, -1925.136982096879+753.482084428708j,
        [1719, 1698, 1701, 1704, 1707, 1710, 1713, 1716, 1665, 1668, 1671, 1674, 1677, 1680, 1683, 1686, 1689, 1692, 1695]),
    # Ataraxia Park 4, block B (95.0% hull overlap)
    "osm:w936677679": (1.281268321753+0.002355253084j, -1881.580658436840+712.447152100476j,
        [1624, 1621, 1618, 1615, 1612, 1609, 1606, 1603, 1600, 1583, 1654, 1657, 1651, 1648, 1645, 1642, 1639, 1636, 1633, 1630, 1627]),
    # Ataraxia Park 4, block C (95.7% hull overlap)
    "osm:w936677680": (1.278052170856-0.031105969866j, -1859.140784348024+724.535358305283j,
        [1866, 1863, 1860, 1857, 1854, 1851, 1848, 1845, 1842, 1837, 1896, 1899, 1893, 1890, 1887, 1884, 1881, 1878, 1875, 1872, 1869]),
    # Ataraxia Park 4, block D (97.2% hull overlap)
    "osm:w936677696": (1.401401651297-0.065121526631j, -1900.583790836436+819.536867272605j,
        [1974, 1971, 1968, 1965, 1962, 1959, 1956, 1953, 1950, 1947, 1983, 1986, 1980, 1977]),
    # Ataraxia Park 4, block E (96.7% hull overlap)
    "osm:w936677692": (1.378722976178+0.052754566390j, -1967.378140809636+741.784898603603j,
        [2126, 2123, 2120, 2117, 2114, 2111, 2108, 2105, 2102, 2099, 2129, 2132]),
    # Ataraxia Park 4, block F (93.1% hull overlap)
    "osm:w936677697": (1.517825421616-0.022845038131j, -1990.456099025274+889.690982006393j,
        [1532, 1529, 1535]),
    # Ataraxia Park 4, block G (95.4% hull overlap)
    "osm:w936677693": (1.380530081758+0.023680472518j, -1951.828924692894+760.033596905176j,
        [2048, 2045, 2042, 2039, 2036, 2033, 2030, 2027, 2024, 2018, 2051, 2054]),
    # Ataraxia Park 4, block H (96.2% hull overlap)
    "osm:w936677694": (1.373190856391+0.117919435184j, -2016.850089964698+688.118169065092j,
        [2214, 2211, 2208, 2205, 2202, 2199, 2196, 2193, 2190, 2187, 2217, 2220]),
    # Ataraxia Park 4, block J (93.2% hull overlap)
    "osm:w936677698": (1.495941471989-0.017591751179j, -2003.501992901769+865.746264459540j,
        [2273, 2270, 2267, 2264, 2261, 2258, 2255, 2252, 2246, 2249]),
}

# Digit exemplars from the numbered Y288 plan at Ataraxia Park 2 C.
DIGIT_PATHS = [2475, 2478, 2485, 2488, 2491, 2494, 2497, 2500, 2503, 2506]


def signature(path):
    return tuple(item[0] for item in path["items"])


def line_lengths(path):
    lengths = [abs(item[2] - item[1]) for item in path["items"]]
    return [length / sum(lengths) for length in lengths]


def read_digit(path, samples):
    candidates = [i for i, sample in enumerate(samples) if signature(sample) == signature(path)]
    if len(candidates) == 1:
        return candidates[0]
    # 1 and 7 both contain eight lines. Their relative lengths distinguish them
    # at any rotation, translation or uniform scale.
    if candidates != [1, 7]:
        raise ValueError("Unknown digit outline")
    return min(candidates, key=lambda i: dist(line_lengths(path), line_lengths(samples[i])))


def build(pdf_path):
    if hashlib.sha256(pdf_path.read_bytes()).hexdigest() != SOURCE_SHA256:
        raise ValueError("The PDF does not match the calibrated October 2017 edition.")
    with pymupdf.open(pdf_path) as pdf:
        drawings = pdf[1].get_drawings()
    paths = {d["seqno"]: d for d in drawings}
    samples = [paths[i] for i in DIGIT_PATHS]
    directory = ROOT / "src/apartments"
    plates = json.loads((directory / "published-plates.json").read_text())
    scene = json.loads((ROOT / "public/data/scene.json").read_text())
    by_id = {b["id"]: b for b in scene["buildings"]}
    registered = {}
    for key, (rotation_scale, translation, markers) in CALIBRATION.items():
        if len(markers) != plates[key]["unitCount"]:
            raise ValueError(f"Incomplete numbered plan for {key}")
        rings = [list(zip(r[::2], r[1::2])) for r in by_id[key]["r"]]
        footprint = Polygon(rings[0], rings[1:])
        points = []
        for number, marker in enumerate(markers, 1):
            digits = [read_digit(paths[marker + offset], samples) for offset in (1, 2)]
            if 10 * digits[0] + digits[1] != number:
                raise ValueError(f"Unexpected printed label on {key}, stack {number}")
            rect = paths[marker]["rect"]
            center = complex((rect.x0 + rect.x1) / 2, -(rect.y0 + rect.y1) / 2)
            point = rotation_scale * center + translation
            coordinates = [round(point.real, 2), round(point.imag, 2)]
            if not footprint.contains(Point(coordinates)):
                raise ValueError(f"Stack {number} outside {key}")
            points.append(coordinates)
        registered[key] = points
    rows = [f'  "{key}": ' + json.dumps(points, separators=(",", ":"))
            for key, points in sorted(registered.items())]
    (directory / "stack-positions.json").write_text("{\n" + ",\n".join(rows) + "\n}\n")
    print(f"Registered {sum(map(len, registered.values()))} numbered stacks in {len(registered)} blocks")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: uv run scripts/register_apartment_stacks.py BROCHURE.pdf")
    build(Path(sys.argv[1]))
