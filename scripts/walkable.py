"""2.5 cm walk grid in floor coordinates, stored as open intervals per row."""
from pathlib import Path
import json
import numpy as np
from scipy.ndimage import distance_transform_edt, label
from shapely import MultiPoint, contains_xy, box, union_all
from garden_plans import DEPTH,WIDTH
import re

tmp=Path('.astro/site-tests/flora')
src=Path('frontend/src')
output={}
step=40
for key,depth in {'floor1':7.12,'floor2':8,**DEPTH}.items():
 width=WIDTH.get(key.split('-')[0],7)
 _,objects=json.loads((tmp/(key+'.json')).read_text())
 floors=[];blocks=[];walls=[]
 for name,mat,verts,_ in objects:
  p=np.array(verts)
  low=p.min(0);high=p.max(0)
  if name=='Floor':
   floors.append(box(*low[:2],*high[:2]))
   continue
  if name in ('Garden leaves','Tableware','Throw','Curtains','Section line') or mat=='rug':continue
  if high[2]<.09 or low[2]>1.69:continue
  if name=='Walls' and high[2]>=1.21 and low[2]<=.01:
   # Only full-height masonry can hide the entire street. Keep windows,
   # cupboard doors, handrails and furniture out of this visibility test.
   walls.append(np.round(np.r_[low[:2],high[:2]]-[width/2,depth/2]*2,4).tolist())
  footprint=MultiPoint(p[:,:2]).convex_hull
  if name=='Doors':footprint=footprint.buffer(.008)
  if footprint.area<.0001:footprint=footprint.buffer(.015)
  blocks.append(footprint)
 # Include all edges, gaps and stair openings when computing the visitor radius.
 space=union_all(floors).difference(union_all(blocks))
 nx=round(width*step);ny=round(depth*step)
 field=contains_xy(space,(np.arange(nx)+.5)/step,(np.arange(ny)[:,None]+.5)/step)
 field=distance_transform_edt(np.pad(field,1))[1:-1,1:-1] >= 5
 ids,count=label(field)
 sizes=np.bincount(ids.ravel())
 field &= sizes[ids] >= 135
 # Adjacent rows usually have the same opening intervals.
 rows=[]
 for row in field:
  edges=np.flatnonzero(np.diff(np.r_[False,row,False])).tolist()
  if rows and edges==rows[-1][1:]:rows[-1][0]+=1
  else:rows.append([1,*edges])
 output[key]={'width':nx,'height':ny,'depth':depth,'rows':rows,'walls':walls}
 # Check that all tour entry points are reachable from the rendered floor.
 poses=next(l for l in (src/'data/interior.ts').read_text().splitlines() if key+':' in l or key+"':" in l)
 points=[]
 for x,y in re.findall(r"\['[^']+',([\d.]+),([\d.]+),",poses):
  x=float(x);y=float(y)
  r,c=np.nonzero(field)
  k=np.argmin((c+.5-step*x)**2+(r+.5-step*y)**2)
  points.append((int(ids[r[k],c[k]]),round(float(np.hypot((c[k]+.5)/step-x,(r[k]+.5)/step-y)),2)))
 assert points and len({area for area,_ in points})==1, f'{key}: disconnected rooms {points}'
 assert max(d for _,d in points)<.32, f'{key}: blocked entrance {points}'
 print(key,points)
(src/'data/walkable.json').write_text(json.dumps(output,separators=(',',':'))+'\n')
