"""Build a single static roadside mesh and shadow map for the eight Elara lots."""
from pathlib import Path
from math import sin, cos, pi
import numpy as np, random, struct, sys
tmp=Path('.astro/site-tests/flora')
sys.path.insert(0,str(tmp/'deps'))
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
out=Path('frontend/public/media/flora')
rand=random.Random(183)
rnd=rand.uniform
rng=np.random.default_rng(428)
verts=[]; faces=[]; halo=[]
def add(p,c,kind=6,u=0,v=0):
 verts.append((*p,u,v,*c,kind))
 return len(verts)-1
def quad(a,b,c,d,to=faces):
 to.extend([(a,b,c),(a,c,d)])
edges=[(0,1,3,2),(4,5,7,6),(0,1,5,4),(2,3,7,6),(1,3,7,5),(0,2,6,4)]
def box(x,y,z,X,Y,Z,c,kind=6):
 pts=[(a,b,d) for d in (z,Z) for b in (y,Y) for a in (x,X)]
 for face,f in zip(edges,(.62,1,.91,.7,.71,.93)):
  color=[k*f for k in c] if kind!=4 else c
  quad(*(add(pts[i],color,kind) for i in face))
def limb(p,q,r,R,c):
 p,q=np.array(p),np.array(q)
 n=q-p;n=n/np.linalg.norm(n)
 a=np.cross(n,[1.,0.,0.])
 a=a/np.linalg.norm(a)
 b=np.cross(n,a)
 first=len(verts)
 for j in range(5):
  d=a*cos(j*2*pi/5)+b*sin(j*2*pi/5)
  color=np.array(c)*(.8-.18*d[1]-.1*d[0])
  add(p+d*r,color); add(q+d*R,color)
 for j in range(5):
  k=first+j*2; h=first+(j+1)%5*2
  quad(k,k+1,h+1,h)
def mass(x,y,z,r,c,sides=7):
 # Intersecting clusters at different pitches, with cut-out leaf silhouettes.
 seed=rnd(0,pi)
 for j in range(4):
  t=seed+j*2.4
  dx,dy=cos(t),sin(t)
  u=np.array([dx,dy,0.])
  angle=[.24,1.1,-.96,1.54][j]
  v=np.array([-dy*cos(angle),dx*cos(angle),sin(angle)])
  center=np.array([x,y,z])+np.cross(u,v)*r[2]*rnd(-.28,.28)
  def corner(a,b):
   off=(u*a+v*b)*r*1.31
   light=np.clip(.84+.52*off[2]/r[2]-.2*off[0]-.27*off[1],.40,1.47)
   return add(center+off,np.minimum(np.array(c)*light+[0,3,4],255),8,(a+1)/2,(b+1)/2)
  quad(corner(-1,-1),corner(1,-1),corner(1,1),corner(-1,1))
def tree(x,y,h,s):
 z=-3.44
 bark=[105,85,64]
 p=(x+rnd(-.14,.14),y+.05,z+.47*h)
 limb((x,y,z-.1),p,h*.025,h*.014,bark)
 green=rand.choice([(77,113,48),(101,125,48),(72,108,61),(121,139,58)])
 for j in range(11):
  t=2.4*j
  f=s*rnd(.65,1.02)*(1-j*.072)
  b=(x+cos(t)*f,y+sin(t)*f,z+h*(.60+j*.038))
  limb(p,b,h*.011,.016,bark)
  for i in range(3):
   a=2*i+t
   tx=b[0]+cos(a)*s*.38;ty=b[1]+sin(a)*s*.36;tz=b[2]+rnd(0,.17)*h
   limb(b,(tx,ty,tz),.027,.01,bark)
   size=rnd(.44,.78)*s
   color=np.array(green)*rnd(.68,1.17)
   mass(tx,ty,tz,(size,size*.88,size*.75),color,6)
# Base, footpaths, road, verge and rear planted strip. Units in metres.
box(-26.4,-18.9,-4.04,26.4,10.2,-3.61,(132,123,109))
def surface(x,y,X,Y,z):
 quad(*(add((a,b,z),(255,255,255),5,(a+26.4)/52.8,(b+18.9)/29.1) for a,b in [(x,y),(X,y),(X,Y),(x,Y)]))
surface(-26.4,-14.94,26.4,-8.86,-3.60)
surface(-26.4,-8.86,26.4,-7.248,-3.48)
surface(-26.4,-18.9,26.4,-14.94,-3.48)
surface(-26.4,7.24,26.4,10.2,-3.48)
for a,b in [(-26.4,-24),(24,26.4)]:surface(a,-7.25,b,7.25,-3.48)
stone=(156,149,137)
for y in (-18.9,-14.94,-8.90,10.16):box(-26.4,y,-3.61,26.4,y+.04,-3.482,stone)
for x in (-26.4,26.37):
 for a,b in [(-18.9,-14.94),(-8.86,10.2)]:box(x,a,-3.61,x+.03,b,-3.483,stone)
# Lamp poles on the party lines. Each luminaire gets a small transparent halo.
metal=(52,65,64)
for x in [-24,-12,0,12,24]:
 box(x-.15,-8.39,-3.5,x+.15,-8.09,-3.24,stone)
 box(x-.067,-8.31,-3.25,x+.067,-8.17,1.28,metal)
 box(x-.076,-9.63,1.2,x+.076,-8.17,1.32,metal)
 box(x-.148,-9.86,1.136,x+.148,-9.12,1.23,metal)
 box(x-.13,-9.83,1.102,x+.13,-9.15,1.14,(253,245,215),4)
 quad(*(add((x,-9.49,1.09),(255,200,126),7,u,v) for u,v in [(0,0),(1,0),(1,1),(0,1)]),to=halo)
for x,y,h,s in [(-25.12,-3,5.43,1.31),(25.02,-1.3,5.96,1.39),(-24.24,7.93,7.9,1.74),
 (24.21,7.91,7.2,1.89),(-16.6,8.76,6.8,1.63),(-9.14,8.33,8.27,1.68),(1.86,8.74,7.84,1.78),
 (10.4,8.42,7.2,1.74),(17.11,8.72,8.06,1.83),(-19.96,-17.47,4.9,1.43),(-5.75,-17.52,4.72,1.42),
 (7.,-17.63,5.68,1.54),(20.3,-17.77,5.06,1.57)]:
 tree(x,y,h,s)
for i in range(222):
 if i<106:x,y=-26+i*.495,-18.41+rnd(-.21,.26)
 elif i<164:x,y=(-24.88 if i%2 else 24.88)+rnd(-.28,.28),-6.79+((i-106)//2)*.53
 else:x,y=-25.58+(i-164)*.885,9.36
 w=rnd(.34,.64)
 mass(x,y,-3.26,(w,.52,rnd(.32,.72)),[(108,131,50),(73,107,51),(116,132,53),(82,111,58)][int(i/11)%4],5)
# Mix sparse and dense crowns around the existing Elara tree trunks.
# The planting beds follow each mirrored lot, leaving the driveway clear.
for k in range(8):
 x=(k-3.5)*6+(2.42 if k%2 else -2.42)
 green=np.array(rand.choice([(91,124,56),(94,130,60),(105,138,53),(72,113,49)]))
 height=rnd(-1.04,-.78)
 for i in range(7):
  t=i*2.4+k
  spread=.46*(1-i*.12)
  r=rnd(.42,.56)
  mass(x+spread*cos(t),-5.9+spread*sin(t),height+.086*i,(r,r*.94,r*.89),green*rnd(.82,1.15))
 for j in range(6):
  mass(x+rnd(-.09,.09),-5.2+.52*j,-3.05,(.29,.39,rnd(.26,.43)),
       np.array([(74,100,34),(113,133,50),(121,139,45)][j//2])*rnd(.84,1.1))
for x in [-23.7,-14,-8.6,0,11,17,24.74]:
 box(x-.074,-16.95,-3.52,x+.074,-16.8,-2.81,metal)
 box(x-.078,-16.96,-2.86,x+.078,-16.79,-2.74,(255,241,188),4)
 box(x-.09,-16.98,-2.74,x+.09,-16.77,-2.69,metal)
print(len(verts),'street vertices',len(faces),'triangles',flush=True)
assert len(verts)<65536
data=np.asarray(verts)
with (out/'jalan.bin').open('wb') as f:
 f.write(struct.pack('<III',len(verts),len(faces)*3,len(halo)*3))
 for x,y,z,u,v,r,g,b,kind in verts:
  f.write(struct.pack('<hhhHHBBBB',round(x*1e3),round(y*1e3),round(z*1e3),round(65535*u),round(65535*v),*(min(255,round(a)) for a in (r,g,b,kind))))
 f.write(np.asarray(faces+halo,dtype='<u2').tobytes())

# Trace soft contact shadows into the paving, accounting for all eight houses.
buf=(out/'elara.bin').read_bytes()
count,solid,_=struct.unpack_from('<III',buf)
points=np.frombuffer(buf,'<i2',count*7,12).reshape(-1,7)[:,:3]*.001
idx=np.frombuffer(buf,'<u2',solid,12+count*14).reshape(-1,3)
scene=rtcore_scene.EmbreeScene()
# The leaf geometry uses transparent cards. Blocking sunlight with the whole
# rectangle bakes solid black patches into the road. Trace small leaf clusters
# inside each card instead, without adding geometry to the browser mesh.
quads=np.asarray(faces).reshape(-1,2,3)
is_leaf=data[quads[:,0,0],-1]==8
triangles=[data[quads[~is_leaf].reshape(-1,3),:3]]
corners=data[quads[is_leaf,0],:3]
axis=(corners[:,1]-corners[:,0])*.5
rise=(corners[:,2]-corners[:,1])*.5
centers=(corners[:,2]+corners[:,0])*.5
clusters=np.random.default_rng(884)
for j in range(16):
 angle=clusters.uniform(0,pi*2,(len(centers),1))
 spread=clusters.uniform(.02,.69,(len(centers),1))
 mid=centers+(axis*np.cos(angle)+rise*np.sin(angle))*spread
 a=axis*clusters.uniform(.06,.17,(len(mid),1))
 b=rise*clusters.uniform(.065,.18,(len(mid),1))
 triangles.append(np.stack([mid-a-b,mid+a-b,mid+b],axis=1))
for k in range(8):
 triangles.append(points[idx]*[1 if k%2 else -1,1,1]+[(k-3.5)*6,0,0])
mesh=TriangleMesh(scene,np.concatenate(triangles).astype('f'))
def tile(X,Y):
 road=(Y< -8.86)&(Y> -14.94)
 lawn=(Y< -16.61)|(Y> -7.25)
 color=np.zeros((*X.shape,3))
 paver=np.floor(X*2.5)+np.floor(Y*2.5)*3.812
 dots=(np.abs(X*2.5-np.round(X*2.5))<.031)|(np.abs(Y*2.5-np.round(Y*2.5))<.036)
 color[:]=[186,180,165]
 color+=(np.sin(4.49*paver)*8-dots*23)[:,:,None]
 color[road]=[104,105,105]
 # Slightly uneven aggregate, plus muted wear in the wheel tracks.
 ripple=np.sin(X*1.32+np.sin(Y*1.12))*1.8+np.sin(X*.36-Y*3.)*1.4
 wear=np.exp(-((abs(Y+11.9)-1.21)**2)*3.1)
 color[road]+=(ripple[road]+wear[road]*5)[:,None]
 color[lawn]=[99,127,52]
 gutter=np.minimum(abs(Y+8.86),abs(Y+14.94))
 color[gutter<.18]=[197,193,178]
 color[(gutter<.18)&(np.abs(X-np.round(X))<.022)]=[101,97,88]
 dx=abs(X-np.round(X/12)*12)
 color[(gutter<.29)&(dx<.375)&road]=[57,60,55]
 color[(gutter<.29)&(dx<.375)&road&(np.sin(X*71)>.06)]=[124,126,119]
 color+=rng.normal(0,1,X.shape)[:,:,None]*np.where(lawn,18,np.where(road,8,4))[:,:,None]
 color-=(road*(16*np.exp(-gutter*1.6)+6*np.cos((Y+12)*3)))[:,:,None]
 v=np.stack([X,Y,np.where(road,-3.588,-3.465)],axis=-1).reshape(-1,3).astype('f')
 def rays(d):return scene.run(v,d.astype('f'),query='DISTANCE').reshape(X.shape)
 ao=np.zeros(X.shape)
 for j in range(6):
  ray=rng.normal(size=v.shape)
  ray[:,2]=abs(ray[:,2])+.04
  ao+=np.minimum(1,rays(ray)/1.3)/6
 sun=sum((rays(rng.normal(0,.023,v.shape)+[-.62,-1,.88])>20)*.125 for _ in range(8))
 return np.clip(color*(.33+.34*ao+.33*sun)[:,:,None],0,255).astype('B')
with (tmp/'jalan.rgb').open('wb') as f:
 for block in np.array_split(np.linspace(-18.9,10.2,1024),32):
  f.write(tile(*np.meshgrid(np.linspace(-26.4,26.4,2048),block)).tobytes())

