"""Bake the local BlenderKit library into relief data for Gardenville.
Run with blender --background --factory-startup --disable-autoexec -P scripts/gardenville-materials.py.
Source .blends and intermediate arrays never enter public/.
"""
from pathlib import Path
import sys
import bpy
import numpy as np

library=Path.home()/'blenderkit_data'/'materials'
stage=Path('.astro/site-tests/flora')
stage.mkdir(exist_ok=True,parents=True)
# Each channel is a small greyscale micro-shading term. The actual surface
# colour, window lighting and ambient occlusion come from the house model.
size=512
def sample(key,pattern):
 path=next(library.rglob(key+'_2K_*.blend'))
 with bpy.data.libraries.load(str(path),link=False) as (src,dst):
  dst.images=[next(name for name in src.images if pattern in name.lower())]
 img=dst.images[0]
 w,h=img.size
 if not w or not h:raise RuntimeError('Missing packed image: '+key+' '+pattern)
 data=np.empty(w*h*4,dtype=np.float32)
 img.pixels.foreach_get(data)
 width=w//size;height=h//size
 values=data.reshape(h,w,4)[:size*height,:size*width,:3]
 values=values.reshape(size,height,size,width,3).mean(axis=(1,3))
 bpy.data.images.remove(img)
 return values
def detail(a):
 a=a-np.mean(a)
 return np.clip(a/max(a.std(),.00001),-2.8,2.8)
def strip(key,source):
 pigment=detail(sample(key,source).mean(axis=2))
 slopes=sample(key,'normal')
 relief=detail(slopes[:,:,0]*.64+slopes[:,:,1]*.77)
 rough=detail(sample(key,'roughness')[:,:,0])
 return detail(.66*pigment+.53*relief-.14*rough)
oak=strip('amber-oak','basecolor')
if np.diff(oak,axis=1).std()<np.diff(oak,axis=0).std():oak=oak.T
linen=detail(sample('linen-material','displacement')[:,:,0])
thread=sample('linen-material','normal')
linen=detail(linen*.43+detail(thread[:,:,0]-thread[:,:,1])*.51)
stone=strip('concrete-material','basecolor')
# Give the three materials their own quadrant to preserve contrast in WebP.
wall=strip('plaster','color')
mat=np.block([[oak,linen],[stone,wall]])
np.clip(128+mat*41,0,255).astype('uint8').tofile(stage/'surfaces.gray')
print('Gardenville: wood / linen / concrete / plaster',mat.shape)
