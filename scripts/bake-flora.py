"""Bake sun and sky visibility into a single atlas. Requires numpy, scipy and embreex."""
from pathlib import Path
import json,sys,math
import numpy as np
from scipy.ndimage import gaussian_filter
root=Path('.astro/site-tests/flora')
sys.path.insert(0,str(root/'deps'))
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
target=Path('frontend/public/media/flora')
target.mkdir(parents=True,exist_ok=True)
part=sys.argv[2] if len(sys.argv)>2 else 'model'
inside=part!='model'
colors,objects=json.loads((root/(part+'.json')).read_text())
atlas=2048
samples=int(sys.argv[1]) if len(sys.argv)>1 else 24
rng=np.random.default_rng(64)
white=np.array([1.,1.,1.])
norm=lambda x:x/np.maximum(1e-9,np.linalg.norm(x,axis=-1,keepdims=True))
batches=[]
geo=[]
for name,mat,v,f in objects:
 if not f:continue
 tris=np.array(v)[np.asarray(f)]
 N=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0])
 nz=np.linalg.norm(N,axis=1)>1.e-6
 tris=tris[nz]
 N=norm(N[nz])
 if not len(tris):continue
 geo.append(tris)
 # Project coplanar surfaces per object onto their own small rectangular charts.
 if name.startswith('Garden '):
  batches.append((name,mat,tris,None))
  continue
 planes={}
 for i,n in enumerate(N):
  if n[np.abs(n).argmax()]<0:n=-n
  key=tuple(np.round(np.r_[n,n.dot(tris[i,0])],4))
  planes.setdefault(key,[]).append(i)
 for k,indices in planes.items():
  batches.append((name,mat,tris[indices],np.array(k[:3])))
s=rtcore_scene.EmbreeScene()
mesh=TriangleMesh(s,np.concatenate(geo).astype('f'))
def cast(points,d):
 return s.run(np.ascontiguousarray(points,dtype='f'),np.ascontiguousarray(np.broadcast_to(d,points.shape),dtype='f'),query='DISTANCE')
# Decide which way each wall faces by sampling both sides, including mirrored SketchUp faces.
G=[i for i,b in enumerate(batches) if b[3] is not None]
P=np.array([batches[i][2][0].mean(axis=0) for i in G])
N=np.array([batches[i][3] for i in G])
def visibility(n):
 d=[norm(n+rng.normal(size=n.shape)*.41) for j in range(10)]
 return sum(np.minimum(10,cast(P+.003*n,v)) for v in d)
N[(visibility(N)<visibility(-N))]*=-1
if inside:N[np.abs(N[:,2])>.995,2]=1.
normals=dict(zip(G,N))
charts=[]; plain=[]
for i,(name,mat,t,_) in enumerate(batches):
 n=normals.get(i)
 if n is None:
  plain.append(i)
  continue
 u=norm(np.cross(np.eye(3)[np.argmin(abs(n))],n))
 v=np.cross(n,u)
 basis=np.array([u,v])
 uv=t@basis.T
 low=uv.min(axis=(0,1))
 size=uv.max(axis=(0,1))-low
 if min(size)<.033 or np.prod(size)<.013 or mat in ('iron','metal','glass','charcoal','light','brass'):
  plain.append(i)
  continue
 density=30 if np.min(t[:,:,1])<9.7 else 14
 if mat in ('limestone','oak','teak','paving','roof','door','curtain','linen','lawn','trim'):density=58
 if n[2]<-.9 and t[:,:,2].mean()<.6:density=6
 if inside: density=71 if mat in ('tile','bath','rug','oaklight','grass','linenbed','laminate') else 44
 if mat=='chalk' and abs(n[0])>.99:density=23
 charts.append((i,basis,uv-low,size,density))
def place(factor):
 patches=[];pad=4
 for i,basis,uv,size,den in charts:
  w,h=np.ceil(size*factor*den).astype(int)+1
  patches.append((int(w),int(h),i,basis,uv,size))
 x=y=row=0
 packed={}
 for w,h,i,basis,uv,size in sorted(patches,key=lambda a:-a[1]):
  if x+w+2*pad>atlas:x=0;y+=row;row=0
  if y+h+2*pad>atlas:return None
  packed[i]=(x+pad,y+pad,w,h,basis,uv,size)
  x+=w+2*pad;row=max(row,h+2*pad)
 return packed
scale=1.8
while not (packed:=place(scale)):scale*=.94
print('mesh,charts,texels,scale',sum(len(g) for g in geo),len(charts),sum(w*h for x,y,w,h,*_ in packed.values()),scale,flush=True)
T=np.full((atlas,atlas,3),185,dtype=np.uint8)
coords=[];ns=[];offsets={}
base=0
for i,(x,y,w,h,basis,uv,size) in packed.items():
 xyz=batches[i][2][0,0]
 origin=xyz-uv[0,0]@basis
 a,b=np.meshgrid(np.linspace(.001,.999,w)*size[0],np.linspace(.001,.999,h)*size[1])
 p=origin+np.stack([a,b],axis=-1).reshape(-1,2)@basis
 coords.append(p);ns.append(np.broadcast_to(normals[i],p.shape))
 offsets[i]=slice(base,base+len(p));base+=len(p)
sun=norm(np.array([-.62,-1,.88]))
def light(p,n):
 o=p+.006*n
 ao=np.zeros(len(p))
 sh=np.zeros(len(p))
 u=norm(np.cross(np.eye(3)[np.argmin(abs(n),axis=1)],n))
 v=np.cross(n,u)
 for k in range(samples):
  a=rng.uniform(0,2*np.pi,(len(p),1))
  r=np.sqrt((k+rng.random((len(p),1)))/samples)
  distance=cast(o,np.sqrt(1-r*r)*n+r*np.cos(a)*u+r*np.sin(a)*v)
  ao+=.7*np.minimum(distance/1.2,1.)+.3*np.minimum(distance/6.,1.)
 for k in range(max(1,samples//3)):
  sh+=(cast(o,sun+rng.normal(0,.026,p.shape))>20)
 return np.stack([ao/samples,sh/max(1,samples//3)],axis=1)
points=np.concatenate(coords);ns=np.concatenate(ns)
values=np.concatenate([light(points[j:j+65536],ns[j:j+65536]) for j in range(0,len(points),65536)])
def rgb(mat):
 return np.array(list(bytes.fromhex(colors[mat])),dtype=float)
def shade(i):
 x,y,w,h,basis,uv,size=packed[i]
 name,mat,_,_=batches[i]
 p=points[offsets[i]]
 X,Y,Z=p.T
 n=normals[i]
 ao,sh=gaussian_filter(values[offsets[i]].reshape(h,w,2),(.9,.9,0)).reshape(-1,2).T
 d=max(0,np.dot(n,sun))
 albedo=np.broadcast_to(rgb(mat),p.shape).copy()
 noise=rng.normal(0,1.,len(X))
 def lines(t,r):
  return abs(t-np.rint(t))<r
 if mat=='paving':
  tiled=np.sin(np.floor(X*2)*42.+np.floor(Y*2)*13.67)
  albedo+= (noise*4 +tiled*6-31*(lines(X*2,.02)|lines(Y*2,.02)))[:,None]
 elif mat in ('teak','oak','door'):
  albedo+=(noise*4+10*np.sin(120*X+np.sin(2*Z))+3*np.sin(240*X))[:,None]
 elif mat=='roof':
  albedo+=(noise*5+np.cos(27*X)*7-24*lines(X*3.6,.045)-20*lines((Y-7.009)*4.126,.06))[:,None]
 elif mat=='lawn':albedo+=(noise*13)[:,None]
 else:albedo+=(noise*1.9)[:,None]
 ambient=(.4+.48*ao+.055*n[2])[:,None]*[.995,1.,1.05]
 direct=(sh*d)[:,None]*[.37,.324,.265]
 c=albedo*(ambient+direct)
 if mat in ('curtain','linen'):
  c=albedo*(.8+.12*np.sin(71*X)[:,None] if mat=='curtain' else .79)*[1.08,.99,.91]
  c+=(np.cos(4*Z)*9+np.cos(7*X)*8)[:,None]
 if inside:
  if mat in ('tile','bath'):
   albedo-=(14*(lines(X*1.53,.014)|lines(Y*1.53,.014)))[:,None]
  if mat in ('sand','rug','wool','linenbed','olive','cream','sage'):albedo+=noise[:,None]*5
  if mat in ('laminate','oaklight','walnut'):albedo+=(noise*2+6*np.cos(X*70+2*np.sin(Y*10)+Z))[:,None]
  if mat=='grass':albedo+=noise[:,None]*18
  c=albedo*((.45+.421*ao)[:,None]*[1.,.99,.99]+(sh*d)[:,None]*[.22,.19,.16])
 elif min(Y)<9.8 and min(Z)<8.6:
  for lx,ly,lz in [(2.72,7.74,7.37),(5.47,7.76,7.53),(1.91,8.02,3.97),(5.26,8.02,3.97),(2.93,9.08,3.97),(4.27,8.89,3.02)]:
   dy=(Y-ly)**2
   dz=Z-lz
   r2=(X-lx)**2+dy+dz**2
   c+=(np.exp(-r2*3.7)*.66+np.exp(-r2*17)*.45)[:,None]*[136,94,48]
 return np.clip(c,0,255).reshape(h,w,3)

# 14 bytes per vertex (mm positions, UNORM16 UV, RGBA8 tint and material ID).
import struct
from scipy.spatial import ConvexHull
verts={}
opaque=[];glass=[]
for i,(name,mat,tris,_) in enumerate(batches):
 if i in packed:
  x,y,w,h,basis,uv,size=packed[i]
  T[y-4:y+h+4,x-4:x+w+4]=np.pad(shade(i),((4,4),(4,4),(0,0)),mode='edge')
  tex=np.round(((x+.5,y+.5)+uv/size*(w-1,h-1))/atlas*65535)
  tint=[255,255,255];kind=0
 else:
  n=normals.get(i)
  tint=np.clip(rgb(mat)*(.72+.36*max(0,n.dot(sun)) if n is not None else .95),0,255)
  tex=np.zeros((*tris.shape[:2],2))
  kind=2 if mat=='glass' else 1
  if mat=='light':tint=[255,244,195]
 if mat.startswith('leaf'):
  tint=rgb(mat)*(.62 if tris[:,:,2].mean()<1.2 else 1)
 for t,coord in zip(tris,tex):
  origin=[3.5,3.56 if part=='floor1' else 4.,.43] if inside else [3.577,9.33,4.72]
  pc=np.rint((t-origin)*1000)
  for v,st in zip(pc,coord):
   key=struct.pack('<hhhHHBBBB',*map(int,(*v,*st,*tint,kind)))
   (glass if kind==2 else opaque).append(verts.setdefault(key,len(verts)))
assert len(verts)<65536
# The viewer projects just these extreme vertices to fit every angle without clipping.
positions=np.frombuffer(b''.join(verts),dtype='<i2').reshape(-1,7)[:,:3]
hull=positions[ConvexHull(positions).vertices]
with open(target/(part+'.bin' if inside else 'flora.bin'),'wb') as f:
 f.write(struct.pack('<III',len(verts),len(opaque),len(glass)))
 f.write(b''.join(verts))
 f.write(np.asarray(opaque+glass,dtype='<u2').tobytes())
 f.write(hull.tobytes())
print(len(verts),'vertices',len(opaque)//3,len(glass)//3)
(root/(part+'.rgb' if inside else 'light.rgb')).write_bytes(T.tobytes())

