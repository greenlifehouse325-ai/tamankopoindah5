"""Pair the two furnished sections in a single draw with shared texture coordinates."""
from pathlib import Path
import struct
import numpy as np
from scipy.spatial import ConvexHull

tmp=Path('.astro/site-tests/flora')
dst=Path('frontend/public/media/flora')
for name in ['edelweiss','calista','peony','flora']:
 verts=[];solid=[];glass=[]
 count=0
 textures={'rgb':[],'mood':[]}
 for i in [1,2]:
  src='floor'+str(i) if name=='flora' else name+'-'+str(i)
  raw=(dst/(src+'.bin')).read_bytes()
  n,s,g=struct.unpack_from('<III',raw)
  v=np.frombuffer(raw,'<i2',n*7,12).reshape(n,7).copy()
  v[:,1]+=(2*i-3)*2250
  v[:,2]+=(2*i-3)*2020
  uv=v.view('<u2')[:,3]
  uv[:]=uv//2+(i-1)*32768
  verts.append(v)
  idx=np.frombuffer(raw,'<u2',s+g,12+14*n).astype('i')+count
  count+=n
  solid.append(idx[:s]);glass.append(idx[s:])
  for ext,tiles in textures.items():
   c=np.fromfile(tmp/(src+'.'+ext),dtype='B')
   if len(c)>1024*1024*3:c=c.reshape(1024,2,1024,2,3).mean((1,3)).astype('B')
   tiles.append(c.reshape(1024,1024,3))
 assert count<65536
 p=np.concatenate(verts)
 points=p[:,:3]
 hull=points[ConvexHull(points).vertices]
 with (dst/(name+'-open.bin')).open('wb') as f:
  f.write(struct.pack('<III',count,sum(map(len,solid)),sum(map(len,glass))))
  for a in [p,np.concatenate(solid+glass).astype('<u2'),hull]:f.write(a.tobytes())
 for ext,tiles in textures.items():
  (tmp/(name+'-open.'+ext)).write_bytes(np.concatenate(tiles,axis=1).tobytes())

