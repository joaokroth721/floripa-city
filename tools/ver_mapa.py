"""Desenha um pedaço do dado aberto com os contornos dos bairros. Uso: python tools/ver_mapa.py oeste sul leste norte saida.png (precisa de matplotlib)"""
import sys
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
import build_map as b
from matplotlib.collections import LineCollection, PolyCollection
w,s,e,n=map(float,sys.argv[1:5]); fig,ax=plt.subplots(figsize=(17,17*(n-s)/(e-w)))
def polys(g): return [p for p in b.polygons(g)]
from shapely.geometry import box; B=box(w,s,e,n)
for _,p,g in b.load('water'):
    if g.geom_type.endswith('Polygon') and g.intersects(B):
        for q in polys(b.shapely.make_valid(g).intersection(B)): ax.fill(*q.exterior.xy,color='#bcd9ee',lw=0)
ax.add_collection(PolyCollection([list(q.exterior.coords) for _,p,g in b.load('building') if g.intersects(B) for q in polys(g)],fc='#999',lw=0))
C={'trunk':'#c00','primary':'#d60','secondary':'#b80','tertiary':'#770'}
seen=set()
for nm,p,g in b.load('segment'):
    if not g.intersects(B): continue
    br='is_bridge' in str(p.get('road_flags'))
    if p['class'] in ('footway','path','steps','cycleway','service'): 
        if br: ax.plot(*g.xy,color='m',lw=2)
        continue
    ax.plot(*g.xy,color='m' if br else C.get(p['class'],'#555'),lw=1.6 if p['class'] in C else .7)
    if nm and nm not in seen and g.length>60:
        seen.add(nm); m=g.interpolate(.5,normalized=True)
        if B.contains(m): ax.text(m.x,m.y,nm.replace('Rua ','').replace('Avenida','Av'),fontsize=6,color='#004')
for r in b.REGIONS:
    for q in polys(r.shape): ax.plot(*q.exterior.xy,color='g',lw=2)
for k in('orla','aterro'):
    for q in polys(b.GROUND[k]): ax.plot(*q.exterior.xy,color='c',lw=1,ls='--')
ax.set_xlim(w,e);ax.set_ylim(s,n)
st=100 if e-w<3500 else 500
ax.set_xticks([x for x in range(int(w//st)*st,int(e)+1,st)]);ax.set_yticks([x for x in range(int(s//st)*st,int(n)+1,st)]);ax.tick_params(labelsize=6,axis='both');plt.xticks(rotation=90);ax.grid(lw=.2);plt.tight_layout();plt.savefig(sys.argv[5],dpi=95)
