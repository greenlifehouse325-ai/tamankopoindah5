"""Fold Cycles irradiance into the existing ground-floor WebGL light atlas."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter

root = Path('.astro/site-tests/flora')
stage = root / 'studio'
info = np.load(root / 'studio-uv.npz')
illumination = np.load(root / 'studio-light.npy')
base = np.fromfile(stage/'floor1.rgb', dtype=np.uint8).reshape(2048,2048,3)
output = base.copy()
uv = info['uv'] * 2048 - .5
centres = uv.mean(axis=1)
xyz = info['points']

# Work within each UV island so neighbouring rooms cannot bleed into one another.
for x,y,w,h in info['charts']:
    tile = illumination[y:y+h,x:x+w]
    if np.percentile(tile,90)<.008:
        continue
    faces = np.flatnonzero((centres[:,0]>=x)&(centres[:,0]<x+w)&
                           (centres[:,1]>=y)&(centres[:,1]<y+h))
    if not len(faces):
        continue
    # Bound the study to the living room, dining area and kitchen, including
    # the continuous slab shared with the bedroom on the opposite side.
    xy = xyz[faces,:,:2].reshape(-1,2)
    axes = uv[faces].reshape(-1,2)
    basis = np.linalg.lstsq(np.c_[axes,np.ones(len(axes))],xy,rcond=None)[0]
    px,py = np.meshgrid(np.arange(x,x+w),np.arange(y,y+h))
    world = px[:,:,None]*basis[0]+py[:,:,None]*basis[1]+basis[2]
    wx,wy = world[:,:,0],world[:,:,1]
    mix = np.clip((4.05-wx)*4,0,1)*np.clip((wy-.46)*5,0,1)
    mix *= 1-np.clip((wx-2.38)*6,0,1)*np.clip((wy-5.47)*6,0,1)
    if not mix.any():
        continue
    # Reduce path-tracing variance and compress LED peaks before downsampling.
    # The original per-texel contact shading and time-of-day masks stay intact.
    light = np.log1p(1.85*np.minimum(5.,tile))
    soft = gaussian_filter(light,(1.6,1.6,0),mode='nearest')
    light = .75*soft+.25*gaussian_filter(light,(.72,.72,0),mode='nearest')
    luminance = light @ np.array([.26,.65,.09])
    chroma = light-luminance[:,:,None]
    warm = np.clip(.702+.315*luminance,.70,1.14)[:,:,None]+.20*chroma
    factor = 1.+mix[:,:,None]*(warm-1.)
    rgb = np.clip(np.rint(base[y:y+h,x:x+w]*factor),0,255).astype('uint8')
    output[y-4:y+h+4,x-4:x+w+4] = np.pad(rgb, ((4,4),(4,4),(0,0)), mode='edge')
if not np.any(base != output):
    raise RuntimeError("Missing studio light contribution")
output.tofile(stage/'floor1-cycles.rgb')
print('Texels relit:', np.count_nonzero((base!=output).any(axis=2)))
