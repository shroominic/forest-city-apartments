"""Rebuild the compact apartment traces from hand measurements of the 2025 Residence Floor Plans, page 1.

The sourceUrl on each record leads to the developer's drawing. Render the image
bounding boxes on page 1 at 4 pixels per PDF point in the source orientation.
The wall, room and furniture coordinates below are in pixels from the top left
of each crop. Image xrefs: Y221 = 332, Y288 = 330, Y225 = 324, Y076 = 334.
Plan dimensions come from the dimension strings. Y288 shows two length options;
the rendered example uses the midpoint. The entrance swing is outside the deck.
"""
import json
from pathlib import Path

# Coordinates were read from the corresponding scaled page-1 image crops. Use
# their occupied unit extents, omitting exterior AC shelves and planter strips.
plans = {}
def add(series, variant, size, bounds, side, outline, walls, balconies, rooms, furniture):
    left,top,right,bottom = bounds
    def xy(pt):
        x,y=pt
        return [round((x-left)/(right-left),4),round((y-top)/(bottom-top),4)]
    plans[series] = {
        'variant':variant,'size':size,'exteriorSide':side,'outline':[xy(p) for p in outline],
        'walls':[xy(w[:2])+xy(w[2:]) for w in walls],
        'balconies':[[xy(p) for p in poly] for poly in balconies],
        'rooms':[{'name':label,'at':xy(p)} for label,p in rooms],
        'furniture':[{'kind':kind,'at':xy(p),'size':sz,**({'angle':angle} if angle else {})}
                     for kind,p,sz,angle in furniture],
        'sourceUrl':'https://forestcity-mm2h.com/wp-content/uploads/2026/08/Residence20Floor20Plans.pdf#page=1',
        'note':'Representative published layout. The exact variant and handedness at this position are unverified.'
    }

add('Y221','A2/A2a',[8.7,10],[18,50,466,540],'right',
    [(184,50),(379,50),(379,215),(466,215),(466,395),(380,395),(380,540),(18,540),(18,386),(35,386),(35,127),(184,127)],
    [(184,52,379,52),(379,52,379,215),(379,215,408,215),(379,394,466,394),(380,394,380,538),
     (380,538,166,538),(113,538,18,538),(18,538,18,386),(18,386,35,386),(35,386,35,128),
     (35,128,78,128),(148,128,184,128),(184,128,184,52),
     (184,128,184,219),(184,219,195,219),(235,219,379,219),
     (380,216,380,248),(380,365,380,395),(184,392,380,392),(184,392,184,400),(184,441,184,538),
     (18,392,109,392),(106,440,106,538)],
    [[(380,217),(464,217),(464,392),(380,392)]],
    [('Living', (295,260)),('Dining',(128,315)),('Kitchen',(108,199)),('Bath',(63,468)),
     ('Bedroom',(277,458)),('Primary bedroom',(304,124))],
    [('bed',(298,113),[1.68,2.1],0),('bed',(321,476),[1.5,2],180),
     ('sofa',(283,364),[2.15,.83],0),('table',(79,309),[1.42,1],0),
     ('counter',(116,151),[2.2,.55],0),('counter',(51,195),[.50,.97],0),('bath',(70,519),[1.14,.68],0)])
add('Y288','A2',[6.4,9.55],[88,94,383,525],'top',
    [(205,94),(383,94),(383,525),(88,525),(88,144),(205,144)],
    [(88,145,116,145),(202,145,232,145),(236,145,251,145),(361,145,383,145),
     (383,96,383,525),(383,525,286,525),(236,525,88,525),(88,525,88,145),
     (231,146,231,272),(231,312,231,320),(88,320,231,320),(203,320,203,377),
     (88,377,135,377),(168,377,203,377),(88,423,151,423),(185,423,202,423),
     (202,423,202,525),(288,423,383,423),(288,423,288,444),(288,481,288,525)],
    [[(230,94),(383,94),(383,144),(230,144)]],
    [('Bedroom 1',(169,225)),('Living',(302,248)),('Dining',(282,340)),('Bath',(155,349)),
     ('Bedroom 2',(151,477)),('Kitchen',(249,472)),('Study',(336,476))],
    [('bed',(125,235),[1.5,2],90),('bed',(132,486),[.95,1.92],90),
     ('sofa',(350,242),[2.0,.77],90),('table',(329,355),[.90,.9],0),
     ('counter',(214,474),[.52,1.76],0),('table',(344,498),[.68,.42],0)])
add('Y225','A4',[6.4,8.9],[165,80,476,513],'top',
    [(165,80),(325,80),(325,137),(476,137),(476,406),(354,406),(354,513),(165,513)],
    [(165,80,165,513),(165,513,268,513),(317,513,354,513),(354,513,354,406),
     (354,406,476,406),(476,406,476,137),(476,137,449,137),(350,137,304,137),
     (183,138,165,138),(324,137,324,327),(374,323,476,323),(378,323,378,331),
     (378,369,378,406),(378,406,324,406),(324,406,324,373),(165,405,264,405),
     (264,405,264,420),(263,456,263,513)],
    [[(165,80),(325,80),(325,139),(165,139)]],
    [('Living',(257,241)),('Dining',(262,350)),('Bedroom',(398,239)),('Bath',(420,367)),
     ('Kitchen',(311,457)),('Study',(203,465))],
    [('sofa',(191,231),[2,.73],90),('table',(208,332),[1.1,.92],0),
     ('bed',(417,240),[1.5,2],90),('counter',(339,461),[.48,1.66],0),
     ('table',(213,443),[.82,.54],0)])
add('Y076','A2',[6.4,9.8],[32,46,346,505],'top',
    [(32,46),(194,46),(194,104),(346,104),(346,505),(32,505)],
    [(32,46,32,505),(32,505,140,505),(185,505,346,505),(346,505,346,104),
     (346,104,314,104),(229,104,172,104),(55,104,32,104),(192,104,192,299),
     (242,293,346,293),(250,293,250,338),(250,365,250,378),(192,378,346,378),
     (192,345,192,409),(192,450,192,505)],
    [[(32,46),(194,46),(194,104),(32,104)]],
    [('Living',(113,190)),('Dining',(112,315)),('Kitchen',(92,436)),('Primary bedroom',(278,202)),
     ('Bath',(280,337)),('Bedroom',(267,445))],
    [('sofa',(62,183),[2.0,.75],90),('table',(72,321),[1.05,.85],0),
     ('bed',(273,212),[1.58,2.06],90),('bed',(315,445),[.97,1.91],0),
     ('counter',(49,431),[.50,1.83],0)])
for key, dining, seats, fixtures in [
    ('Y221', 3, 4, {4: 'sink', 5: 'hob'}), ('Y288', 3, 4, {4: 'sink'}),
    ('Y225', 1, 5, {3: 'sink'}), ('Y076', 1, 4, {4: 'sink'})
]:
    items = plans[key]['furniture']
    items[dining]['chairs'] = seats
    for i, fixture in fixtures.items():
        items[i]['fixture'] = fixture

# One item per line permits checking the normalized geometry against the PDF.
def write(out):
    out.write('{\n')
    for i,(key,plan) in enumerate(plans.items()):
        out.write('  '+json.dumps(key)+': {\n')
        for j,(field,v) in enumerate(plan.items()):
            out.write('    '+json.dumps(field)+': '+json.dumps(v,ensure_ascii=False,separators=(',',':'))+(',' if j+1<len(plan) else '')+'\n')
        out.write('  }'+(',' if i+1<len(plans) else '')+'\n')
    out.write('}\n')
output = Path(__file__).resolve().parents[1] / 'src/apartments/compact-interiors.json'
with output.open('w') as file:
    write(file)
