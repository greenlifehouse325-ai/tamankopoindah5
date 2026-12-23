"""Bake a compact environment probe from Poly Haven's CC0 Kloofendal 48d Partly Cloudy."""
from pathlib import Path
import bpy
import numpy as np

tmp = Path('.astro/site-tests/flora')
probe = bpy.data.images.load(str((tmp/'kloofendal.hdr').resolve()))
w, h = probe.size
assert (w, h) == (2048, 1024)
pixels = np.empty(h*w*4, np.float32)
probe.pixels.foreach_get(pixels)
radiance = pixels.reshape(h,w,4)[::-1,:,:3][:576].clip(0,100)
# Keep detail in the clouds at the viewer's fixed daylight exposure.
display = (radiance * [.95,1.05,1.12])**.56
display = np.minimum(display,.79)+.21*(1.-np.exp(-np.maximum(0,display-.79)*4.75))
(display*255+.5).astype('uint8').tofile(tmp/'sky.rgb')
