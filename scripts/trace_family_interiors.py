"""Reproduce the four family-apartment schematics from measured drawing marks.

Run: python3 scripts/trace_family_interiors.py

Country Garden Pacificview's October 2017 floor-plan brochure, PDF page 1,
identifies the variants and prints dimensions in millimetres. For legibility,
coordinates below refer to the matching floor-plan sheets published at
https://forestcitycindy.com/floorplans.html, displayed 1050 px wide with the
original aspect ratio. The sheet IDs below identify the exact source images.
The drawings were checked against the brochure. The source images remain external.

Each wall follows a structural centerline and stops at a drawn door, balcony
opening or large glazed opening. Fine joinery, plants, duct covers and narrow
service ledges are omitted. Furnishings are simplified footprints measured
from the presentation drawings. The normalized outline encloses usable space
and balconies. The full metric extent includes their projections beyond the
dimension chains. Rotation and handedness relative to individual units are
unverified. Used as typical interiors, not as-built plans.

The Y222 B diagram highlights the squared end pair on both its 6- and 8-unit
plates. Y222 A2 highlights the pair at the opposite end. Plate count alone
cannot select these variants or identify the interior of an intervening unit.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BROCHURE = ("https://newlaunch-my.ippstatic.com/live/MY/brochure/20171009%20"
            "%E6%B4%8B%E6%88%BF%E6%88%B7%E5%9E%8B%E6%8A%98%E9%A1%B5Floorplan%20Brochure.pdf#page=1")
OUTPUT = {}


def plan(series, variant, sheet, bounds, size, side, outline, walls, balconies, rooms, furniture):
    xmin, ymin, xmax, ymax = bounds
    def xy(x, y):
        assert xmin <= x <= xmax and ymin <= y <= ymax, (series, x, y)
        return [round((x - xmin) / (xmax - xmin), 4), round((y - ymin) / (ymax - ymin), 4)]
    def metres(w, d):
        return [round(w * size[0] / (xmax - xmin), 2), round(d * size[1] / (ymax - ymin), 2)]
    def furnishing(kind, x, y, w, d, angle, detail=None):
        item = {"kind": kind, "at": xy(x, y), "size": metres(w, d), "angle": angle}
        if detail:
            item.update(detail)
        return item
    data = {
        "variant": variant,
        "size": size,
        "exteriorSide": side,
        "outline": [xy(*p) for p in outline],
        "walls": [xy(x1,y1) + xy(x2,y2) for x1,y1,x2,y2 in walls],
        "balconies": [[xy(*p) for p in polygon] for polygon in balconies],
        "rooms": [{"name": name, "at": xy(x, y)} for name, x, y in rooms],
        "furniture": [furnishing(*entry) for entry in furniture],
        "sourceUrl": BROCHURE,
        "sheetUrl": "https://forestcitycindy.com/assets/apartments-plan-" + str(sheet) + ".jpg",
        "note": "Typical published layout. The variant, dimensions and handedness of this individual apartment are unverified.",
    }
    OUTPUT[series] = data


# Y223 A: 4.20/4.25 + 3.30/3.25 + 1.70 + 5.00 + 3.60 = 17.80 m.
# The horizontal 4.20 m bedroom span and 3.30 m kitchen span set the scale
# for the projecting entry terrace, whose full width is not dimensioned.
plan("Y223", "A", 12, (103,206,434,632), [13.90,17.80], "left",
     [(146,206),(357,206),(357,425),(434,425),(434,545),(292,545),(292,632),
      (146,632),(146,545),(103,545),(103,426),(146,426)],
     [(162,207,300,207),(329,207,357,207),(357,207,357,291),(357,336,357,364),
      (357,393,357,446),(357,534,357,545),(424,425,434,425),(434,425,434,545),
      (430,545,434,545),(349,545,405,545),(276,545,300,545),(146,545,252,545),
      (292,545,292,632),(285,631,292,631),(146,631,270,631),(146,625,146,632),
      (146,529,146,552),(146,425,146,442),(146,287,146,310),
      (146,307,250,307),(246,307,246,359),(246,381,246,386),(146,386,246,386),
      (298,206,298,233),(298,255,298,279),(277,278,357,278),(277,278,277,317),
      (277,340,277,426),(277,350,357,350),(277,426,295,426),(338,426,357,426),
      (146,426,247,426),(160,390,160,426),(225,408,225,426),(247,409,247,426),
      (242,574,242,632),(266,574,292,574)],
     [[(103,426),(146,426),(146,545),(103,545)]],
     [("Primary bedroom",212,251),("Primary bath",325,239),("Bedroom",196,345),
      ("Bedroom / study",318,315),("Bath",191,407),("Kitchen",317,391),
      ("Living",208,488),("Dining",309,493),("Entry terrace",394,485),
      ("Bedroom",195,586),("En-suite bath",267,605),("Balcony",123,489)],
     [("bed",205,240,40,48,0),("bed",193,341,41,45,0),("bed",193,600,43,49,180),
      ("sofa",196,439,53,18,0),("sofa",160,483,44,16,-90),("table",206,486,27,22,0),
      ("table",306,488,36,36,0,{"chairs":6}),("table",337,312,34,16,90),("sofa",394,440,45,17,0),
      ("table",391,467,18,18,0),("counter",320,357,69,11,0,{"fixture":"sink"}),("counter",350,390,48,10,90,{"fixture":"hob"}),
      ("bath",344,253,16,34,0)])

# Y222 A2: width 2.00+1.30+3.10+3.90+1.40. Depth 1.70+1.50+1.80+3.80+3.65.
plan("Y222", "A2", 10, (57,245,387,596), [11.70,12.45], "right",
     [(150,245),(261,245),(261,293),(348,293),(348,385),(387,385),(387,495),
      (348,495),(348,596),(170,596),(170,536),(113,536),(113,494),(57,494),
      (57,335),(150,335)],
     [(150,245,261,245),(150,245,150,335),(238,293,325,293),(348,371,348,398),
      (348,483,348,510),(348,578,348,596),(170,595,190,595),(208,595,348,595),
      (170,495,170,596),(156,536,205,536),(113,536,127,536),(113,521,113,536),
      (113,463,113,504),(57,494,113,494),(57,456,57,494),(57,385,57,405),
      (57,385,86,385),(110,335,123,335),(141,335,204,335),(113,335,113,412),
      (113,385,204,385),(204,335,204,358),(204,381,204,385),(237,293,237,355),
      (237,381,237,385),(237,385,348,385),(170,494,203,494),(229,494,348,494),
      (232,535,232,596),(229,536,232,536)],
     [[(348,385),(387,385),(387,495),(348,495)]],
     [("Bedroom",206,289),("Bedroom",296,341),("Bath",159,360),("Utility",83,358),
      ("Kitchen",84,439),("Dining",175,433),("Living",285,451),("Primary bedroom",286,546),
      ("En-suite bath",198,569),("Balcony",369,440)],
     [("bed",180,301,37,49,-90),("bed",301,336,50,56,0),("bed",303,561,47,62,180),
      ("sofa",324,457,58,20,90),("sofa",288,426,59,18,0),("table",291,454,34,31,0),
      ("table",173,430,42,41,0,{"chairs":10}),("counter",67,449,71,13,-90,{"fixture":"hob"}),("bath",191,579,30,18,0)])

# Y222 B: width 4.20+3.30+4.30. The 11.50 m interior chain ends at y=508;
# the curved balcony edge projects about 2.05 m past the chain.
plan("Y222-B", "B", 11, (95,199,414,564), [11.80,13.55], "bottom",
     [(209,199),(367,199),(367,259),(414,259),(414,564),(362,560),(320,555),
      (297,550),(297,508),(95,508),(95,259),(209,259)],
     [(209,199,367,199),(209,199,209,259),(367,199,367,259),(348,259,371,259),
      (399,259,414,259),(414,259,414,550),(398,508,414,508),(280,508,314,508),
      (297,508,297,550),(205,508,223,508),(95,397,95,487),(95,337,95,361),
      (118,259,212,259),(200,259,200,313),(228,259,256,259),(273,259,299,259),(249,259,249,348),
      (299,259,299,348),(276,348,299,348),(249,348,254,348),(95,348,209,348),
      (175,348,175,374),(175,396,175,398),(95,398,175,398),(209,343,209,350),
      (209,374,209,508),(209,384,268,384),(293,384,299,384),(299,384,299,508)],
     [[(297,508),(414,508),(414,564),(362,560),(320,555),(297,550)]],
     [("Bedroom",150,302),("Primary bedroom",150,451),("En-suite bath",138,375),
      ("Bath",273,301),("Kitchen",322,226),("Utility",240,226),("Dining",350,312),
      ("Living",360,447),("Bedroom",250,449),("Balcony",359,531)],
     [("bed",142,296,44,57,0),("bed",140,465,49,61,-90),("bed",245,450,46,57,90),
      ("sofa",395,448,86,21,90),("table",350,449,31,29,0),("table",329,313,31,43,90,{"chairs":6}),
      ("counter",302,206,39,13,0,{"fixture":"sink"}),("counter",337,206,30,13,0,{"fixture":"hob"}),("counter",359,234,44,13,90)])

# Y220 A1/A1a: width 3.50+3.70+3.20; depth 1.30+5.60+3.90.
plan("Y220", "A1/A1a", 9, (77,247,437,621), [10.40,10.80], "top",
     [(77,292),(199,292),(199,247),(325,247),(325,292),(437,292),(437,487),
      (347,487),(347,552),(257,552),(257,621),(129,621),(129,508),(77,508)],
     [(77,310,77,508),(179,292,221,292),(305,292,347,292),(417,292,437,292),
      (199,247,199,440),(325,247,325,292),(437,292,437,437),(437,458,437,487),
      (325,487,437,487),(347,487,347,552),(320,552,347,552),(257,552,268,552),
      (257,552,257,621),(241,621,257,621),(129,621,206,621),(129,588,129,621),
      (113,508,200,508),(77,508,92,508),(77,430,151,430),(150,430,150,435),
      (150,464,150,508),(200,472,200,532),(200,597,200,621),(326,292,326,428),
      (326,462,326,487),(364,427,437,427),(371,427,371,431),(371,460,371,487)],
     [[(199,247),(325,247),(325,292),(199,292)]],
     [("Primary bedroom",136,359),("Bedroom",380,361),("Living",260,365),
      ("Dining",269,503),("Kitchen",159,566),("En-suite bath",111,468),
      ("Bath",401,457),("Balcony",258,269)],
     [("bed",123,363,67,84,-90),("bed",385,351,55,70,90),("sofa",311,367,61,19,90),
      ("sofa",263,324,46,19,0),("table",266,367,38,45,0),("table",272,507,43,42,0,{"chairs":6}),
      ("counter",141,560,91,15,-90,{"fixture":"sink"}),("counter",168,609,53,15,0,{"fixture":"hob"}),("table",262,275,19,19,0)])

if __name__ == "__main__":
    lines = []
    for series, spec in OUTPUT.items():
        rows = ['    ' + json.dumps(k) + ': ' + json.dumps(v, separators=(',', ':')) for k,v in spec.items()]
        lines.append('  ' + json.dumps(series) + ': {\n' + ',\n'.join(rows) + '\n  }')
    (ROOT / 'src/apartments/interior-plans.json').write_text('{\n' + ',\n'.join(lines) + '\n}\n')
