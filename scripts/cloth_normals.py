"""Pack octahedral normals and two lighting factors into the existing 32 UV bits."""
import numpy as np

def encode_cloth(vertices,opaque):
 # Only points sharing the same material, UV light and position are smoothed.
 buf=np.frombuffer(vertices,'u1').reshape(-1,14).copy()
 cloth=np.isin(buf[:,13],[14,15])
 if not cloth.any():return vertices
 p=buf.view('<i2')[:,:3].astype(float)
 triangles=np.asarray(opaque).reshape(-1,3)
 tri=triangles[cloth[triangles[:,0]]]
 a,b,c=p[tri].transpose(1,0,2)
 n=np.cross(b-a,c-a)
 n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9)
 normals=np.zeros_like(p)
 np.add.at(normals,tri.ravel(),n.repeat(3,axis=0))
 v=normals[cloth]
 v/=np.maximum(np.abs(v).sum(axis=1,keepdims=True),1e-9)
 xy=np.where(v[:,2:]>=0,v[:,:2],np.where(v[:,:2]>=0,1,-1)*(1-np.abs(v[:,1::-1])))
 uv=buf.view('<u2')[:,3:5]
 exposure=np.rint(uv[cloth]/257)
 uv[cloth]=exposure+256*np.rint((xy*.5+.5)*255)
 return buf.tobytes()
