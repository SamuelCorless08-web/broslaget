import json, math, sys
from shapely.geometry import shape, Point, MultiPoint, box, LineString, mapping
from shapely.ops import unary_union, voronoi_diagram, nearest_points
G='/tmp/geo/'
D={f['properties']['name']:shape(f['geometry']).buffer(0) for f in json.load(open(G+'utan_simplified.json'))['features']}
W=unary_union([shape(f['geometry']).buffer(0) for f in json.load(open(G+'vatten_simplified.json'))['features']])
sys.path.insert(0,'/tmp/sk')
CONT={'A':['GAMLA STAN','RIDDARHOLMEN','SKEPPSHOLMEN'],'B':['NORRMALM'],'C':['VASASTADEN'],
 'D':['ÖSTERMALM','HJORTHAGEN','LADUGÅRDSGÄRDET'],'E':['DJURGÅRDEN'],
 'F':['KUNGSHOLMEN','MARIEBERG','STADSHAGEN','KRISTINEBERG','FREDHÄLL'],'G':['SÖDERMALM'],
 'H':['LÅNGHOLMEN','REIMERSHOLME','LILLA ESSINGEN','STORA ESSINGEN']}
SEED={'A1':(18.0715,59.3245),'A2':(18.0645,59.3247),'A3':(18.0693,59.3283),'A4':(18.0830,59.3262),'A5':(18.0875,59.3222),
'B1':(18.0580,59.3310),'B2':(18.0650,59.3325),'B3':(18.0630,59.3355),'B4':(18.0718,59.3315),'B5':(18.0765,59.3285),
'C1':(18.0330,59.3460),'C2':(18.0380,59.3400),'C3':(18.0480,59.3430),'C4':(18.0570,59.3390),'C5':(18.0560,59.3495),
'D1':(18.0730,59.3365),'D2':(18.0800,59.3350),'D3':(18.0890,59.3320),'D4':(18.0920,59.3390),'D5':(18.1100,59.3420),'D6':(18.1000,59.3560),
'E1':(18.0960,59.3270),'E2':(18.1050,59.3245),'E3':(18.1250,59.3300),'E4':(18.1450,59.3225),
'F1':(18.0520,59.3275),'F2':(18.0440,59.3315),'F3':(18.0310,59.3335),'F4':(18.0240,59.3280),'F5':(18.0040,59.3335),'F6':(18.0160,59.3380),
'G1':(18.0720,59.3195),'G2':(18.0630,59.3170),'G3':(18.0500,59.3170),'G4':(18.0330,59.3160),'G5':(18.0730,59.3140),'G6':(18.0760,59.3080),'G7':(18.0850,59.3170),'G8':(18.0950,59.3120),
'H1':(18.0280,59.3215),'H2':(18.0190,59.3180),'H3':(18.0050,59.3240),'H4':(17.9900,59.3230)}
LON0,LAT0,LON1,LAT1=17.972,59.364,18.168,59.300
CS=math.cos(math.radians(59.33)); K=1000/((LON1-LON0)*CS)
def P(lon,lat): return ((lon-LON0)*CS*K,(LAT0-lat)*K)
VH=(LAT0-LAT1)*K
terr={}
for c,ds in CONT.items():
    land=unary_union([D[d] for d in ds])
    ids=[t for t in SEED if t[0]==c]
    vor=voronoi_diagram(MultiPoint([SEED[t] for t in ids]),envelope=land.envelope.buffer(0.05))
    for cell in vor.geoms:
        for t in ids:
            if cell.contains(Point(SEED[t])): terr[t]=cell.intersection(land)
view=box(LON0,LAT1,LON1,LAT0)
bg=view.difference(W)
def path(g,tol=0):
    g=g.simplify(tol) if tol else g
    polys=[g] if g.geom_type=='Polygon' else [p for p in getattr(g,'geoms',[]) if p.geom_type=='Polygon']
    out=[]
    for p in polys:
        for r in [p.exterior,*p.interiors]:
            pts=[P(*xy) for xy in r.coords]
            out.append('M'+' '.join(f'{x:.1f},{y:.1f}' for x,y in pts)+'Z')
    return ''.join(out)
m=json.load(open('/tmp/sk/map.json'))
res={'viewBox':[0,0,1000,round(VH)],'water':'', 'land':path(bg,0.00005),'territories':{},'continents':{},'links':[]}
for t,g in terr.items():
    lp=Point(SEED[t]) if g.contains(Point(SEED[t])) else g.representative_point()
    x,y=P(lp.x,lp.y)
    res['territories'][t]={'d':path(g),'x':round(x,1),'y':round(y,1),'area':g.area}
TC={t['id']:t['continent'] for t in m['territories']}
for c in sorted(set(TC.values())): res['continents'][c]=path(unary_union([terr[t].buffer(0.00002) for t in terr if TC[t]==c]).buffer(-0.00002))
for l in m['links']:
    a,b=terr[l['a']],terr[l['b']]
    if l['type']=='land':
        if a.distance(b)>1e-6: print('NOT TOUCHING',l['a'],l['b'],round(a.distance(b)*111000),'m')
        res['links'].append({**l})
    elif l['type']=='bridge':
        pa,pb=nearest_points(a,b); d=pa.distance(pb)
        if d<0.0004:  # extend tiny gaps a bit
            pass
        res['links'].append({**l,'p':[P(pa.x,pa.y),P(pb.x,pb.y)]})
    elif l['type']=='train':
        res['links'].append({**l})
    else:
        ta,tb=res['territories'][l['a']],res['territories'][l['b']]
        res['links'].append({**l,'p':[(ta['x'],ta['y']),(tb['x'],tb['y'])]})
json.dump(res,open('/tmp/sk/geo-out.json','w'))
print('ok',len(res['territories']),round(VH))
