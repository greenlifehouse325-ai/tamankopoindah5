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
from garden_plans import WIDTH,DEPTH
from garden_trees import specimen
from cloth_normals import encode_cloth
inside=part in ('floor1','floor2') or part in DEPTH
if inside:
 origin=[WIDTH[part.split('-')[0]]/2,DEPTH[part]/2,.43] if part in DEPTH else [3.5,3.56 if part=='floor1' else 4.,.43]
other=not inside and part!='model'
colors,objects=json.loads((root/(part+'.json')).read_text())
if part in ('elara','elara-1'):
 from elara_details import enrich
 enrich(objects,part)
studio='--studio' in sys.argv
if studio:
 if part!='floor1':raise ValueError('The studio light rig is for Flora floor 1 only')
 # Keep intermediates separate until the UV bake and the mobile atlas both succeed.
 target=root/'studio'
 target.mkdir(exist_ok=True)
 objects=[obj for obj in objects if obj[0]!='Cutlery']
 for name,mat,verts,_ in objects:
  if name!='Doors':continue
  for point in verts:
   # Inverse of the walkthrough wall stretch. The handle is not at transom height.
   if mat=='brass':point[2]-=1.02/(1+1.49/1.1)
   elif mat=='walnut':point[2]=min(point[2],(2.30+.149)/(1+1.49/1.1))
 objects.extend(json.loads((root/'studio-props.json').read_text()))
atlas=2048
samples=int(sys.argv[1]) if len(sys.argv)>1 else 24
if part in DEPTH:atlas=1024
rng=np.random.default_rng(64)
white=np.array([1.,1.,1.])
norm=lambda x:x/np.maximum(1e-9,np.linalg.norm(x,axis=-1,keepdims=True))
batches=[]
geo=[]
room_geo=[]
leaf_coords={}
partitions=('Doors','Window','Walls','Section line','Curtains','Stairwell')
def room_points(points,name):
 # Match the raised partitions used in the walkthrough vertex shader.
 if name.split(' / ')[0] not in partitions:return points
 p=points.copy()
 p[...,2]+=1.49*np.clip((p[...,2]-.11)/1.1,0,1)
 return p
for name,mat,v,f in objects:
 if not f:continue
 tris=np.array(v)[np.asarray(f)]
 N=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0])
 nz=np.linalg.norm(N,axis=1)>1.e-6
 tris=tris[nz]
 N=norm(N[nz])
 if not len(tris):continue
 if inside and mat not in ('glass','light'):
  room_geo.append(room_points(tris,name))
 if name.split(' / ')[0] in ('Upholstery','Throw','Tartan'):
  batches.append((name.split(' / ')[0],mat,tris,None))
  geo.append(tris)
  continue
 if name.split(' / ')[0] not in ('Loft','Pottery'):geo.append(tris)
 # Project coplanar surfaces per object onto their own small rectangular charts.
 if inside and name=='Garden leaves':leaf_coords[tuple(tris[0,0])]=v
 if name.startswith('Garden ') or name in ('Tableware','Dressing','Pottery','Turned oak'):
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
if inside:
 # Trace only direct sunlight in the full room. The open plan still needs
 # diffuse sky visibility, and glass must transmit rather than block the sun.
 # Stop at the facade. A ceiling continuing past the glazing would
 # also shadow rays that have already left the building.
 ceiling=np.array([[0,0,2.72],[12,0,2.72],[12,12,2.72],[0,12,2.72]])
 # Rectangular daylight sources match the actual exterior window openings.
 windows=[]
 for label,finish,pts,_ in objects:
  if label!='Window' or finish!='glass':continue
  v=room_points(np.asarray(pts,dtype=float),label)
  lo=v.min(0);hi=v.max(0)
  windows.append(((lo+hi)*.5,(hi-lo)*[.95,0.,.94]))
 def window_light(o,n):
  # Pick the window with the largest projected solid angle per sample.
  # The irradiance from twelve stratified points is soft even in doorways.
  best=np.zeros(len(o))
  source=np.zeros_like(o); size=np.zeros_like(o)
  for center,span in windows:
   delta=center-o
   area=span[0]*span[2]
   d2=(delta*delta).sum(1)
   incidence=np.maximum(.0,(n*delta).sum(1))
   weight=area*incidence*abs(delta[:,1])/((d2+.18*area)**2+.001)
   mask=weight>best
   best[mask]=weight[mask];source[mask]=center;size[mask]=span
  total=np.zeros(len(o))
  active=best>.002
  if active.any():
   start=o[active]
   span=size[active];center=source[active]
   area=span[:,0]*span[:,2]
   for i in range(12):
    uv=(np.array([i%3,i//3])+rng.random((len(start),2)))/[3,4]-.5
    target=center.copy()
    target[:,0]+=uv[:,0]*span[:,0]
    target[:,2]+=uv[:,1]*span[:,2]
    v=target-start
    d2=(v*v).sum(axis=1)
    cosine=np.maximum(0.,(v*n[active]).sum(1))
    hit=cast(start,v,room_scene)
    total[active]+=(hit>.991)*area*cosine*abs(v[:,1])/(d2+.12*area)**2
  return np.sqrt(np.clip(total/12,0,1.6))
 room_geo.append(ceiling[[[0,1,2],[2,3,0]]])
 room_scene=rtcore_scene.EmbreeScene()
 room_triangles=np.concatenate(room_geo).astype('f')
 room_mesh=TriangleMesh(room_scene,room_triangles)
 room_n=norm(np.cross(room_triangles[:,1]-room_triangles[:,0],room_triangles[:,2]-room_triangles[:,0]))
 # A single indirect diffuse bounce from the sunlit floor or opposite wall.
 # Embree runs at export time. No screen-space pass or frame history needed.
 def indirect(o,n,count):
  total=np.zeros(len(o))
  for k in range(count):
   rays=norm(n+norm(rng.normal(size=o.shape)))
   ids=room_scene.run(np.ascontiguousarray(o,dtype='f'),np.ascontiguousarray(rays,dtype='f'),query='INTERSECT')
   total+=(ids<0)*.78
   mask=ids>=0
   rid=ids[mask];nn=room_n[rid]
   p=o[mask];v=rays[mask]
   denom=(nn*v).sum(axis=1)
   distance=((room_triangles[rid,0]-p)*nn).sum(axis=1)/np.where(abs(denom)<1.e-7,1.e-7,denom)
   normal=nn*np.where(denom[:,None]<0,1.,-1.)
   hit=p+v*distance[:,None]+normal*.008
   incidence=np.maximum(0,normal@sun)
   total[mask]+=(cast(hit,sun,room_scene)>20)*incidence
  return np.sqrt(total/count)
def cast(points,d,scene=s):
 return scene.run(np.ascontiguousarray(points,dtype='f'),np.ascontiguousarray(np.broadcast_to(d,points.shape),dtype='f'),query='DISTANCE')
# Decide which way each wall faces by sampling both sides, including mirrored SketchUp faces.
G=[i for i,b in enumerate(batches) if b[3] is not None]
P=np.array([batches[i][2][0].mean(axis=0) for i in G])
N=np.array([batches[i][3] for i in G])
def visibility(n):
 d=[norm(n+rng.normal(size=n.shape)*.41) for j in range(10)]
 return sum(np.minimum(10,cast(P+.003*n,v)) for v in d)
N[(visibility(N)<visibility(-N))]*=-1
if inside:
 # The generators wind walls and cabinetry outwards. Visibility alone tends
 # to flip normals on the wall behind a wardrobe or behind the sofa.
 for j,i in enumerate(G):
  name,_,tri,_=batches[i]
  if name.split(' / ')[0] in ('Walls','Window','Curtains','Loft','Doors','Wardrobe','Kitchen','Cupboard','Counter','Worktop'):
   a,b,c=tri[0]
   N[j]=norm(np.cross(b-a,c-a))
 N[np.abs(N[:,2])>.995,2]=1.
if other:
 for j,i in enumerate(G):
  if batches[i][1] in ('paving','lawn','roof') and abs(N[j,2])>.4 and N[j,2]<0:N[j]*=-1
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
 if inside: density=71 if mat in ('tile','bath','rug','oaklight','grass','linenbed','laminate','walnut') else 44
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
if studio:
 # Unwrap the invisible Cycles receiver with the same charts as the viewer.
 points=[];texcoords=[];rectangles=[]
 for i,(x,y,w,h,basis,uv,size) in packed.items():
  name,mat,tris,_=batches[i]
  t=room_points(tris,name)
  if t[:,:,0].min()>4.1 or t[:,:,2].max()<-.005:continue
  st=((x+.5,y+.5)+uv/size*(w-1,h-1))/atlas
  flip=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])@normals[i]<0
  order=np.where(flip[:,None],[2,1,0],[0,1,2])
  points.append(np.take_along_axis(t,order[:,:,None],1)+normals[i]*.002)
  texcoords.append(np.take_along_axis(st,order[:,:,None],1))
  rectangles.append((x,y,w,h))
 np.savez(root/'studio-uv.npz',points=np.concatenate(points),uv=np.concatenate(texcoords),
          charts=np.array(rectangles))
print('mesh,charts,texels,scale',sum(len(g) for g in geo),len(charts),sum(w*h for x,y,w,h,*_ in packed.values()),scale,flush=True)
T=np.full((atlas,atlas,3),185,dtype=np.uint8)
lighting=np.zeros_like(T)
coords=[];ns=[];offsets={};daylight=[]
base=0
for i,(x,y,w,h,basis,uv,size) in packed.items():
 xyz=batches[i][2][0,0]
 chart_origin=xyz-uv[0,0]@basis
 a,b=np.meshgrid(np.linspace(.001,.999,w)*size[0],np.linspace(.001,.999,h)*size[1])
 p=chart_origin+np.stack([a,b],axis=-1).reshape(-1,2)@basis
 if inside:daylight.append(room_points(p,batches[i][0]))
 coords.append(p);ns.append(np.broadcast_to(normals[i],p.shape))
 offsets[i]=slice(base,base+len(p));base+=len(p)
sun=norm(np.array([-.62,-1,.88]))
west=norm(np.array([1.,-.62,.42]))
if inside:
 sun=norm(np.array([.491,-1.,.657]))
 west=norm(np.array([-.68,-1.,.41]))
 daylight=np.concatenate(daylight)
def sun_visibility(o,axis,count,spread):
 scene=room_scene if inside else s
 visible=np.zeros(len(o))
 for k in range(count):
  visible+=cast(o,axis+rng.normal(0,spread,o.shape),scene)>20
 return visible/count
def light(p,n,start):
 o=p+.006*n
 ao=np.zeros(len(p))
 u=norm(np.cross(np.eye(3)[np.argmin(abs(n),axis=1)],n))
 v=np.cross(n,u)
 for k in range(samples):
  a=rng.uniform(0,2*np.pi,(len(p),1))
  r=np.sqrt((k+rng.random((len(p),1)))/samples)
  distance=cast(o,np.sqrt(1-r*r)*n+r*np.cos(a)*u+r*np.sin(a)*v)
  ao+=.7*np.minimum(distance/1.2,1.)+.3*np.minimum(distance/6.,1.)
 if inside:
  o=daylight[start:start+len(p)]+.006*n
  # Sample full-height fittings in place. Expanding the low cutaway's AO
  # would otherwise project the sofa's shadow halfway up the wall.
  raised=np.flatnonzero(o[:,2]>p[:,2]+.01)
  if len(raised):
   room_ao=np.zeros(len(raised))
   for k in range(12):
    rays=norm(n[raised]+norm(rng.normal(size=o[raised].shape)))
    room_ao+=np.minimum(1.,cast(o[raised],rays,room_scene)/.89)
   ao[raised]=samples*(.24+.76*room_ao/12)
 sh=sun_visibility(o,sun,max(1,samples//3),.009 if inside else .025)
 sunset=sun_visibility(o,west,4,.034)
 if inside:
  bounce=indirect(o,n,18 if part in ("floor1","floor2") else 10)
  return np.stack([ao/samples,sh,sunset,bounce,window_light(o,n)],axis=1)
 return np.stack([ao/samples,sh,sunset],axis=1)
points=np.concatenate(coords);ns=np.concatenate(ns)
values=np.concatenate([light(points[j:j+65536],ns[j:j+65536],j) for j in range(0,len(points),65536)])
def rgb(mat):
 return np.array(list(bytes.fromhex(colors[mat])),dtype=float)
# Local luminaires in each source coordinate system, followed by attenuation radius.
lights={
 'model':[(2.72,7.74,7.37,1.04),(5.47,7.76,7.53,1.0),(1.91,8.02,3.97,.85),(5.26,8.02,3.97,.95),(2.93,9.08,3.97,1.),(4.27,8.89,3.02,1.1),(2.4,6,.72,1.65),(.5,3.28,.84,.96)],
 'elara':[(-1.96,-.64,-.44,1.05),(1.80,-1.875,-.516,.9),(-.52,-.84,.145,.78),(-.45,-.68,-3.,1.63),(2.42,-5.8,-3.24,.91)],
 'calista':[(-1.8,-.67,-1.98,.98),(1.95,-1.15,1.25,1.1),(1.65,-.61,-1.98,.89),(.14,-.49,-4.56,1.9),(2.35,-4.1,-4.68,1.07)],
 'edelweiss':[(-1.47,-1.54,2.37,1.2),(-1.82,-1.04,-1.18,.95),(.78,-1.12,-1.18,1.12),(.12,-1.19,-3.88,1.72),(-1.91,-4.54,-3.76,1.)],
 'peony':[(-2.43,-1.09,-1.55,1.),(2.25,-.91,-1.55,1.24),(2.02,-.74,2.22,1.1),(-1.13,-.71,2.22,1.27),(.1,-1.63,-4.36,1.98),(-2.94,-5.22,-4.62,1.14)],
 'floor1':[(.4,1.62,.94,1.55),(1.89,4.21,1.2,1.62),(1.26,6.28,1.24,1.48),(3.74,6.63,.39,.9),(6.6,2.31,.73,1.46),(5.5,1.1,1.48,1.75),(6.22,4.3,.98,1.43),(6.,6.64,1.13,1.3)],
 'floor2':[(.4,3.,.72,1.57),(6.61,3.,.72,1.57),(1.9,1.55,1.29,1.82),(4.31,1.,1.1,1.35),(3.81,5.29,1.31,1.91),(1.1,4.65,1.34,1.5),(1.3,7.25,1.05,1.34),(5.43,6.3,.82,1.72)]}
if part in DEPTH:
 lights[part]=[(origin[0],origin[1],1.7,2.04)]
 for name,material,vecs,_ in objects:
  if name=='Loft':continue
  if material=='light' or name in ('Dining table','Coffee table','Worktop','Vanity','Handrail'):
   x,y,z=np.mean(vecs,axis=0)
   lights[part].append((x,y,1.12,1.67 if material=='light' else 1.52))
# Integrate actual diffuser disks and linear lights into the room atlas.
# No per-light shadow passes or extra samplers on the phone.
def fixture_light(o,n):
 energy=np.zeros(len(o))
 for center,span,power,omni in fixtures:
  diff=center-o
  active=(np.einsum('ij,ij->i',diff,diff)<3.25) & (np.einsum('ij,ij->i',diff,n)>-.052)
  if not active.any():continue
  delta=diff[active]
  start=o[active]
  normals=n[active]
  for t in [-.38,-.12,.12,.38]:
   ray=delta+span*t
   d2=np.einsum('ij,ij->i',ray,ray)
   inv=1/np.sqrt(d2+.003)
   incidence=np.maximum(0,np.einsum('ij,ij->i',ray,normals)*inv)
   cone=1 if omni else np.maximum(0,ray[:,2]*inv)
   clear=cast(start,ray,room_scene)>.987
   energy[active]+=power*.25*clear*incidence*cone*np.maximum(0.,1.-d2*.31)/(.09+d2)
 return np.minimum(1.,np.sqrt(energy))
fixtures=[]
strips=[]
if inside:
 for name,mat,v,f in objects:
  if mat!='light':continue
  c=np.mean(v,axis=0);s=np.ptp(v,axis=0)
  if c[2]>2.5:continue
  if s[0]>.32 and s[1]<.055 and s[0]>1:
   strips.append((np.min(v,axis=0)[0],np.max(v,axis=0)[0],np.mean(v,axis=0)[1]))
  omni=bool(s[2]>.19 or (part=='floor1' and c[1]>6.8 and c[2]<.15))
  c[2]-=0 if omni else .019
  power=.183 if omni else .39 if s[0]>.35 and s[1]>.3 else .102 if name=='Reading light' else .052
  fixtures.append((c,s*[.81,.93,0.],power,omni))
if inside:
 luminous=np.concatenate([fixture_light(daylight[i:i+65536]+ns[i:i+65536]*.006,ns[i:i+65536]) for i in range(0,len(points),65536)])
def shade(i):
 x,y,w,h,basis,uv,size=packed[i]
 name,mat,_,_=batches[i]
 p=points[offsets[i]]
 X,Y,Z=p.T
 n=normals[i]
 samples_chart=values[offsets[i]].reshape(h,w,-1)
 ao,sh,eve=gaussian_filter(samples_chart[:,:,:3],(.69,.69,0)).reshape(-1,3).T
 if inside:
  bounce=gaussian_filter(samples_chart[:,:,3],max(1.9,min(6.,.11*max(w,h)))).ravel()
  daylight_fill=gaussian_filter(samples_chart[:,:,4],max(1.1,min(3.6,.035*max(w,h)))).ravel()
 warm=np.zeros_like(ao)
 for lx,ly,lz,r in lights[part]:
  dist=((X-lx)**2+(Y-ly)**2+(Z-lz)**2)/(r*r)
  warm+=(.85*np.exp(-dist*(.97 if inside else 1.84))+.4*np.exp(-dist*9))
 warm*=.38+.62*ao
 if inside:
  glow=gaussian_filter(luminous[offsets[i]].reshape(h,w),1.2).ravel()
  warm=.77*warm+.61*glow
 if mat in ('curtain','linen'):warm[:]=1.
 if mat=='roof':warm*=.05
 # Interior blue stores direct morning light separately so it can fade
 # completely at dusk. Exterior blue remains ambient visibility.
 channels=np.stack([warm,eve*max(0,n@west),sh*max(0,n@sun) if inside else ao],axis=1)
 lighting[y-4:y+h+4,x-4:x+w+4]=np.pad((np.clip(channels,0,1)*255).astype('B').reshape(h,w,3),((4,4),(4,4),(0,0)),mode='edge')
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
  large_slab=(part=='floor2' and name=='Floor') or (part=='floor1' and name in ('Floor','Splashback','Table','Loft'))
  # Elara has plank flooring and seamless stone tops. No tile grout under the grain.
  if part=='elara-1' and name in ('Floor','Worktop','Dining table'):large_slab=True
  if mat in ('tile','bath') and not large_slab:
   albedo-=(14*(lines(X*1.53,.014)|lines(Y*1.53,.014)))[:,None]
  if mat in ('sand','rug','wool','linenbed','olive','cream','sage'):albedo+=noise[:,None]*5
  if mat=='rug':
   u=X-X.min();v=Y-Y.min()
   seam=np.minimum(np.minimum(u,u.max()-u),np.minimum(v,v.max()-v))
   albedo+=((5*np.cos(36*X+12*abs(np.cos(6*Y))))-31*(abs(seam-.078)<.018)-21*(abs(seam-.14)<.009))[:,None]
  if mat=='tile':
   albedo+=((np.sin(X*6+Y+np.cos(Y*5+X)*.65)*2+noise)*.95)[:,None]
  if mat in ('laminate','oaklight','walnut'):
   cross=Y if abs(n[0])>.8 else X
   along=Y if abs(n[2])>.8 else Z
   wave=cross*53.+np.sin(6*along+cross)*.68+.32*np.cos(16*cross-2*along)
   albedo+=(noise*2.1+4*np.cos(wave)+3.5*np.sin(wave*2.27)+3*np.sin(cross*20+along))[:,None]
  if mat=='grass':albedo+=noise[:,None]*18
  # Diffuse skylight and a warm floor bounce, with stronger contact shadows.
  sky=(.16+.516*ao+.046*max(0,n[2]))[:,None]*[1.,.986,.972]
  c=albedo*(sky+bounce[:,None]*[.498,.542,.598])
  if mat == 'plaster':
   c=albedo*((.171+.378*ao)[:,None]*[1.,.99,.966]+bounce[:,None]*[.477,.522,.581])
   # Tangential plaster variation and soft bounced daylight.
   c*=np.clip(.91+.088*np.exp(-.41*Y),.87,1.01)[:,None]
   # The cove is concealed above the wall panels.
   height=daylight[offsets[i],2]
   c+=np.exp(-abs(2.61-height)*4.1)[:,None]*[63,43,24]
   if part in ('floor1','floor2','elara-1'):
    # Diffuse plaster softens the low-frequency Monte Carlo grain. Retain
    # the contact term and the separate direct-sun channel at full detail.
    c=.35*c+.65*gaussian_filter(c.reshape(h,w,3),(1.6,1.6,0)).reshape(-1,3)
    c+=np.exp(-abs(2.535-height)*7.5)[:,None]*[34,20,7]
  c+=albedo*daylight_fill[:,None]*[.247,.278,.314]
  c+=glow[:,None]*[55,39,21]
  if name=='Loft' and mat=='walnut':
   c+=np.exp(-abs(1.08-Z)*4.2)[:,None]*[86,56,27]
  if n[2]>.98 and name in ('Carpet','Floor','Dining table','Coffee table','Table','Worktop','Bed'):
   # Short, almost vertical rays keep small objects grounded even when
   # the main lightmap is downsampled for phones.
   contact=np.zeros(len(p))
   for a in np.arange(8)*np.pi/4:
    hit=cast(p+[0,0,.002],np.array([np.cos(a)*.68,np.sin(a)*.68,1.]))
    contact+=np.exp(-hit/.177)/8
   c*=(1-.51*gaussian_filter(contact.reshape(h,w),.92).reshape(-1,1))
  if part in ('floor1','elara-1') and name in ('Loft','Splashback','Cupboard','Worktop','Table','Dining table') and mat in ('wool','tile','cream'):
   # Denoise each atlas island independently, leaving narrow contact shadows
   # and the separately packed sun mask intact. Veins are resolved in WebGL.
   c=.14*c+.86*gaussian_filter(c.reshape(h,w,3),(2.1,2.1,0)).reshape(-1,3)
   if mat=='wool':
    c+=np.exp(-1.1*(Z-1.43)**2)[:,None]*[12,10,8]
   if mat=='tile' and name=='Loft' and Y.min()>6.9:
    # Grazing light above the planter strip and below the concealed track.
    c+=(np.exp(-1.7*Z)+np.exp(-4.*abs(2.6-Z)))[:,None]*[77,53,28]
  if name in ('Splashback','Worktop','Walls','Kitchen','Cupboard'):
   # Warm strip lighting beneath the wall cabinets.
   px,py,pz=room_points(p,name).T
   for left,right,back in strips:
    dist=np.maximum(0,np.maximum(left-px,px-right))
    pool=np.exp(-12*dist**2-4*(py-back)**2-2.6*(pz-1.48)**2)
    c+=pool[:,None]*[57,41,25]
 elif other:
  if mat=='chalk':c*=.98
  if part=='elara':
   # Darker honed carport paving and reflected warmth in the two covered entries.
   if mat=='paving':
    c*=np.array([.717,.748,.796])
    c+=(noise*4)[:,None]
   if mat=='limestone' and name=='Joinery':
    # Narrow wall wash fans out down the honed stone inset.
    fall=np.maximum(0,-Z-.516)
    beam=np.exp(-((X-1.80)/(.138+.16*fall))**2-1.94*fall)
    c=c*.824+beam[:,None]*[94,66,34]
   if mat=='door':
    c=albedo*(.53+.462*ao)[:,None]
    c-=(lines((Z+.04)*2.5,.017)*15)[:,None]
   if mat in ('chalk','door','iron','paving'):
    c*=((.72+.28*ao)+.037*sh*d)[:,None]
    for lx,ly in [(-1.71,-.34),(.78,-2.09)]:
     dz=Z+.05
     pool=((X-lx)**2+(Y-ly)**2)/(.185+.122*dz*dz)
     c+=(np.exp(-pool-1.33*dz**2)*.67+np.exp(-pool*3.5-4*dz**2)*.54)[:,None]*[110,80,41]
  if mat=='curtain':
   if part=='elara':
    c*=.845+.055*np.sin(19*X)[:,None]
   else:c+=14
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
  tint=[255,255,255];kind=3 if mat in ('curtain','linen') else 0
 else:
  n=normals.get(i)
  tint=np.clip(rgb(mat)*(.72+.36*max(0,n.dot(sun)) if n is not None else .95),0,255)
  tex=np.zeros((*tris.shape[:2],2))
  kind=2 if mat=='glass' else 1
  if mat=='light':tint=[255,244,195];kind=4
  # A ribbed paper globe has a soft falloff towards its top and bottom.
  if name=='Loft' and mat=='light' and len(tris)==2 and np.min(tris[:,:,2])>1.22 and np.max(tris[:,:,2])<1.55 and abs(normals[i][2])<.999:
   if np.ptp(tris[:,:,0])<.05 and np.ptp(tris[:,:,1])<.05:
    tex[:,:,0]=np.rint(np.clip((tris[:,:,2]-1.237)/.302,.002,.998)*65535)
    tex[:,:,1]=65535
 if inside and mat=='metal' and kind==1 and i in normals:
  # The metal flake follows the changing surface around taps and sink rims.
  # Octahedral encoding in a reserved interval keeps the cutaway tags intact.
  n=normals[i]
  o=n/max(1.e-8,abs(n).sum())
  xy=o[:2] if o[2]>=0 else np.where(o[:2]<0,-1.,1.)*(1.-abs(o[1::-1]))
  tex[:]=np.rint((xy*.5+.5)*[65535,506]+[0,64900])
 if mat.startswith('leaf'):
  tint=rgb(mat)*(.62 if tris[:,:,2].mean()<1.2 else 1)
  if part=='elara':tint=rgb(mat)*[.81,.86,.87]
 if name.split(' / ')[0]=='Loft':
  kind={0:11,1:12,4:13}[kind]
  if mat in ('clay','olive','cream'):kind=12;tint=rgb(mat)*.88
 # Textured faces have spare RGB bytes. Record the surface and projection
 # axis for the detail sampler, preserving the 14-byte vertex layout.
 if not inside and kind==0:
  code={'chalk':6,'limestone':7,'paving':8,'roof':9,'oak':1,'teak':1,'door':1,'border':10}.get(mat,0)
  tint=[code,int(np.argmax(abs(normals[i]))),0]
 if inside and kind in (0,9,11):
  finish={'oaklight':1,'laminate':1,'walnut':1,'tile':2,'bath':2,'rug':3,'grass':4,'plaster':5}.get(mat,0)
  tint=[finish,int(np.argmax(abs(normals[i]))),0]
  if name in ('Worktop','Splashback') or (mat=='tile' and name in ('Table','Loft')):tint[0]=7
  if part=='elara-1' and name=='Dining table':tint[0]=7
  if part in ('floor1','elara-1') and name in ('Loft','Cupboard') and mat=='wool':tint[0]=8
  if mat=='screen':tint[0]=6
 if inside and name=='Floor' and kind==0:
  tint=[11,2,1 if part in ('floor1','floor2') else 0]
 if name in ('Loft','Reading light') and mat=='linenfold' and kind in (1,12):
  tint=np.clip(rgb(mat)*(.795+.17*abs(normals[i][1])),0,255)
  tex[:]=[65535,0]
 if inside and (name.startswith('Garden ') or name=='Tableware'):
  pts,keys=np.unique(tris.reshape(-1,3),axis=0,return_inverse=True)
  center=pts.mean(axis=0)
  height=(pts[:,2]-pts[:,2].min())/max(np.ptp(pts[:,2]),1.e-4)
  if name=='Tableware':
   intensity=.54+.36*height
   palette=rgb(mat)
   if mat in ('cream','porcelain','ceramic','stonepot'):
    radial=norm(pts[:,:2]-center[:2])
    # Interior and exterior of the glazed rim reflect the window differently.
    profile=np.linalg.norm(pts[:,:2]-center[:2],axis=1)
    slope=radial*np.where(profile[:,None]>.83*profile.max(),.933,-.53)
    t=.5+.485*slope[:,0]
    v=.927+.013*slope[:,1]
    tex=np.rint(np.stack([t,v],axis=1)[keys.flatten()]*65535).reshape(-1,3,2)
  elif name=='Garden leaves':
   # A little transmission through the tips and darker folds at the midrib.
   blade=norm(pts[:,:2]-center[:2])
   intensity=.39+.57*height+.23*blade[:,0]-.088*blade[:,1]
   palette=rgb(mat)*[.87,.936,1.22]
   # Each section contains left edge / midrib / right edge.
   blade_pts=leaf_coords[tuple(tris[0,0])]
   leaf_uv={tuple(pt):[j%3*.5,(j//3)/(len(blade_pts)//3-1)] for j,pt in enumerate(blade_pts)}
   tex=np.array([[leaf_uv[tuple(v)] for v in tri] for tri in tris])
   tex=np.rint(np.clip(tex,0,1)*[60000,53000]+[0,6000])
  else:
   intensity=.73+.13*height+.16*(norm(pts[:,:2]-center[:2])@np.array([.34,-.94]))
   palette=rgb(mat)
  garden_tint={tuple(pt):c for pt,c in zip(pts,np.clip(palette*intensity[:,None],0,255))}
 if name in ('Dressing','Pottery','Turned oak'):
  # Smooth shading for curved ceramics, foliage and the metal coffee maker.
  pts,keys=np.unique(tris.reshape(-1,3),axis=0,return_inverse=True)
  smooth=np.zeros_like(pts)
  normals_obj=norm(np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0]))
  np.add.at(smooth,keys.flatten(),normals_obj.repeat(3,axis=0))
  smooth=norm(smooth)
  if name=='Pottery' and (smooth[:,:2]*(pts[:,:2]-pts[:,:2].mean(0))).sum()<0:smooth*=-1
  rays_origin=pts+smooth*.0025
  ao=sum(np.minimum(1.,cast(rays_origin,norm(smooth+norm(rng.normal(size=pts.shape))))/.15) for _ in range(14))/14
  lit=(.85+.21*(smooth@norm(np.array([.36,-.64,.8]))))*(.46+.54*ao)
  palette=rgb(mat)
  if mat=='metal':tex[:]=65535
  if name=='Pottery':
   kind=12
   lit*=.97
  if name=='Turned oak':
   lit*=.77+.18*smooth[:,2]
  if name in ('Turned oak','Pottery'):
   # Store radial normals in the UV slots of these non-atlased objects.
   tx=.01+.98*((smooth[:,0]+1)*.5)
   ty=(.927 if name=='Pottery' else .965)+smooth[:,1]*.013
   tex=np.rint(np.stack([tx,ty],axis=1)[keys.flatten()]*65535).reshape(-1,3,2)
  dressing={tuple(p):c for p,c in zip(pts,np.clip(lit[:,None]*palette,0,255))}
 if name in ('Upholstery','Throw','Tartan'):
  # Accumulate corner normals once, offline, to avoid faceting the fabric on mobile.
  faces=norm(np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0]))
  pts,keys=np.unique(tris.reshape(-1,3),axis=0,return_inverse=True)
  smooth=np.zeros_like(pts)
  np.add.at(smooth,keys.flatten(),faces.repeat(3,axis=0))
  shade_dir=norm(np.array([.55,-.41,.93]))
  # Trace the fabric contact shadows in advance; no texture or lighting pass in WebGL.
  smooth=norm(smooth)
  origin_pts=pts+smooth*.004
  occlusion=np.zeros(len(pts))
  for k in range(32):
   rays=norm(smooth+norm(rng.normal(size=pts.shape)))
   occlusion+=np.minimum(1.,cast(origin_pts,rays)/.48)
  incoming=indirect(origin_pts,smooth,14)
  fill=window_light(origin_pts,smooth)
  intensity=(.62+.178*(smooth@shade_dir)+.254*incoming+.265*fill)*(.27+.73*occlusion/32)
  if name=='Throw':intensity*=.88
  spill=fixture_light(origin_pts,smooth)
  fabric=np.clip(rgb(mat)*intensity[:,None]+spill[:,None]*[43,30,17],0,255)
  fabric={tuple(pt):c for pt,c in zip(pts,fabric)}
  # Reuse the two unused UVs for the light reaching each cushion. No
  # runtime shadow map and no draw per piece of furniture.
  signals=[sun_visibility(origin_pts,axis,16,.026)*np.clip(smooth@axis,0,1) for axis in (sun,west)]
  tex=np.rint(np.stack(signals,axis=1)[keys.flatten()]*65535).reshape(-1,3,2)
  kind=15 if name in ('Throw','Tartan') else 14
 if inside and name.split(' / ')[0] in partitions:
  if kind==0:kind=9
  elif kind==1:kind=10
 if not inside and name.startswith('Garden /'):
  # The original sparse tree remains a cheap occlusion proxy for the light bake.
  if name=='Garden / trunk':
   low=tris.reshape(-1,3).min(0);high=tris.reshape(-1,3).max(0)
   planter=(low+high)*.5
   planter[2]=low[2]
   if not other:planter-=[3.577,9.33,4.72]
  continue
 for t,coord in zip(tris,tex):
  if not inside:origin=[0,0,0] if other else [3.577,9.33,4.72]
  pc=np.rint((t-origin)*1000)
  for v,st,pt in zip(pc,coord,t):
   if part=='elara' and name=='/326x13/3' and mat=='chalk':
    # The source planter has overlapping rim faces. Radial normals keep the
    # curved kerb smooth across its narrow facets on both mirrored lots.
    outward=norm(pt[:2]-np.array([3.,-6.25]))
    value=(.857+outward@np.array([-.04,-.081]))*np.clip(1.+.81*(pt[2]+3.19),.54,1.)
    tint=rgb(mat)*value;kind=1
   if name=='Garden strip':
    tint=np.clip(rgb(mat)*(.42+1.24*(pt[2]+3.326)),0,255)
   if name in ('Dressing','Pottery','Turned oak'):tint=dressing[tuple(pt)]
   if kind in (14,15):tint=fabric[tuple(pt)]
   if inside and (name.startswith('Garden ') or name=='Tableware'):tint=garden_tint[tuple(pt)]
   key=struct.pack('<hhhHHBBBB',*map(int,(*v,*st,*tint,kind)))
   (glass if kind==2 else opaque).append(verts.setdefault(key,len(verts)))
if not inside:
 def tree_point(p,c,kind,u,v):
  vertex=struct.pack('<hhhHHBBBB',*np.rint(p*1000).astype(int),round(u*65535),round(v*65535),
   *np.clip(np.rint(c),0,255).astype(int),kind)
  return verts.setdefault(vertex,len(verts))
 def tree_face(a,b,c,d):opaque.extend([a,b,c,a,c,d])
 specimen(tree_point,tree_face,planter,3.42 if part=='elara' else 2.99 if other else 3.47,
          .982 if part=='elara' else .726 if other else .87,
          651+sum(map(ord,part)),'lot')
assert len(verts)<65536
# The viewer projects just these extreme vertices to fit every angle without clipping.
packed_vertices=np.frombuffer(b''.join(verts),dtype='<i2').reshape(-1,7)
kinds=packed_vertices.view('uint8')[:,13]
positions=packed_vertices[(kinds<11)|(kinds>13),:3]
hull=positions[ConvexHull(positions).vertices]
with open(target/(part+'.bin' if part!='model' else 'flora.bin'),'wb') as f:
 f.write(struct.pack('<III',len(verts),len(opaque),len(glass)))
 f.write(encode_cloth(b''.join(verts),opaque))
 f.write(np.asarray(opaque+glass,dtype='<u2').tobytes())
 f.write(hull.tobytes())
print(len(verts),'vertices',len(opaque)//3,len(glass)//3)
output=target if studio else root
(output/(part+'.rgb' if part!='model' else 'light.rgb')).write_bytes(T.tobytes())
(output/('flora' if part=='model' else part)).with_suffix('.mood').write_bytes(lighting.tobytes())
