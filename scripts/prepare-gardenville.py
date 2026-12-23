"""Prepare visible SketchUp geometry for the existing Flora light baker."""
from pathlib import Path
import json, numpy as np,sys
tmp=Path('.astro/site-tests/flora')
palette,flora=json.loads((tmp/'model.json').read_text())
# Main component, centre XYZ and location of the planting strip at the street.
settings={
 'elara':('/326x13',[2.4016,9.12,2.98],[4.82,3.23,-.39],6.,14.5,-.7),
 'calista':('/16x11#8',[5.8,122.69,5.195],[8.19,118.63,.35],6.,12.1,0.),
 'peony':('/6LEBAR',[25.185,9.68,4.86],[22.226,3.72,.115],7.,13.58,-.42),
 'edelweiss':('/15x12',[36.1,9.265,5.41],[34.18,3.44,.85],5.,13.01,0.)
}
def build(key):
 main,center,plant,width,depth,bottom=settings[key]
 m,rows=json.loads((tmp/(key+'-raw.json')).read_text())
 data=np.load(tmp/(key+'-raw.npy'),mmap_mode='r')
 out=[];off=0
 def append(name,mat,t):
  v,idx=np.unique(np.round(t.reshape(-1,3)-center,5),axis=0,return_inverse=True)
  out.append([name,mat,v.tolist(),idx.reshape(-1,3).tolist()])
 def box(mat,x,y,z,X,Y,Z):
  v=np.array([[a,b,c] for c in [z,Z] for b in [y,Y] for a in [x,X]])
  faces=np.array([[0,1,2],[1,3,2],[4,5,6],[5,7,6],[0,1,4],[1,5,4],[2,3,6],[3,7,6],[0,2,4],[2,6,4],[1,3,5],[3,7,5]])
  append('Surface',mat,v[faces])
 for tree,layer,mat,n,l,h in rows:
  t=data[off:off+n].reshape(-1,3,3);off+=n
  if not tree.startswith(main) or 'toren' in tree or 'tangki' in tree:continue
  size=np.array(h)-l
  if size.max()<.15 or n>3000 or (n>260 and size.max()<.56):continue
  if key=='peony' and h[1]>16.55:continue
  if key=='elara' and layer in ('kap','grill','handle','pipa','smalls','Barra','Lavanderia','cuerpo'):continue
  low=mat.lower()
  rgba=m.get(mat,[230,225,216,255])
  color='chalk'
  if 'genteng' in low or 'roofing' in low:color='roof'
  elif 'rumput' in low or 'grass' in low:color='lawn'
  elif mat=='POLCARBONAT':color='smoke'
  elif 'glass' in low or 'kaca' in low or rgba[3]<195:color='glass'
  elif 'kureba' in low or mat=='LANTAI CARPORT':color='paving'
  elif 'wood' in low or 'kayu' in low or mat in ('*23','*41','Material7 copy','imp2'):color='oak'
  elif 'expose' in low or 'concrete' in low:color='limestone'
  elif 'kusen' in low or max(rgba[:3])<77:color='iron'
  elif max(rgba[:3])<180:color='smoke'
  elif mat=='Stacy_Shirt':color='stucco'
  if tree=='/326x13/6/0':color='door'
  if n>650 and size.max()<=1.4:continue
  append(tree,color,t)
  if color=='glass' and size[0]>.45 and size[1]<.25 and size[2]>1.1 and l[1]<center[1]+1:
   box('curtain',l[0],h[1]+.32,l[2],h[0],h[1]+.35,h[2])
 # Plinth and landscaping, reused from the approved Flora composition.
 x,y,_=center
 top={'elara':-.51,'calista':-.006,'peony':-.045,'edelweiss':.78}[key]
 box('plinth',x-width/2+.005,y-depth/2,bottom-.04,x+width/2-.005,y+depth/2,top)
 if key=='elara':
  box('lawn',4.57,2.76,-.446,5.255,6.96,-.318)
  # Keep the footprint of the source lock, without the high-poly mechanism.
  box('iron',.941,9.075,.938,.994,9.122,1.246)
  box('brass',.84,9.047,1.046,.98,9.076,1.07)
  # A repeated tuft uses only two triangles per blade. The source planter
  # is narrower at the kerb, with the tree offset towards the front.
  rng=np.random.default_rng(141)
  blades=[[] for _ in range(4)]
  for i in range(64):
   y0=2.83+3.99*i/64
   x0=4.91+rng.uniform(-1,1)*(.165 if y0<3.52 else .265)
   height=rng.uniform(.21,.394)
   for j in range(6):
    a=j*2.4+i
    base=np.array([x0,y0,-.342])
    side=np.array([np.sin(a),-np.cos(a),0])*rng.uniform(.018,.045)
    up=np.array([0,0,height*rng.uniform(.62,1.22)])
    lean=np.array([np.cos(a),np.sin(a),0])*rng.uniform(.063,.182)
    mid=base+up*.65+lean*.31
    blades[(i+j)%4].extend([[base,mid+side,mid-side],[mid-side,mid+side,base+up+lean]])
  for group,mat in zip(blades,['leaf1','leaf2','leaf3','leaf4']):
   append('Garden strip',mat,np.asarray(group))
 if key=='calista':box('paving',2.82,116.65,.001,8.782,117.72,.01)
 for name,mat,v,f in flora:
  if not name.startswith('Garden /'):continue
  t=np.array(v)[np.array(f)]
  t=t[t[:,:,1].mean(axis=1)<4.39]
  if mat.startswith('leaf'):t=t[::2]
  append(name,mat,(t-[.625,3.43,.519])*.814+plant)
 (tmp/(key+'.json')).write_text(json.dumps([palette,out]))
 print(key,len(out),sum(len(x[3]) for x in out))
for k in sys.argv[1:] or settings:build(k)

