"""Create responsive WebP derivatives. Original files are never modified."""
import concurrent.futures as cf
import json
from pathlib import Path
from PIL import Image, ImageOps
ROOT=Path(__file__).resolve().parents[1]
manifest=json.loads((ROOT/'assets/manifest.json').read_text(encoding='utf-8'))
files=[r['file'] for r in manifest['images'] if r['dimensions']]+['generated/gardenville-editorial-hero.png']
def convert(file):
 src=ROOT/'assets'/file
 with Image.open(src) as original:
  im=ImageOps.exif_transpose(original)
  im=im.convert('RGBA') if 'A' in im.getbands() else im.convert('RGB')
  for width in [480,960,1600]:
   dest=ROOT/'frontend/public/images'/Path(file).with_suffix(f'.{width}.webp')
   if dest.exists() and dest.stat().st_mtime>src.stat().st_mtime: continue
   dest.parent.mkdir(parents=True,exist_ok=True)
   copy=im.copy(); copy.thumbnail((width,round(width*2.5)),Image.Resampling.LANCZOS)
   copy.save(dest,'WEBP',quality=83 if width==1600 else 80,method=6)
 return 1
with cf.ThreadPoolExecutor(max_workers=4) as pool: print('Optimized',sum(pool.map(convert,files)),'source images into responsive WebP.')
generated={'source':'cluster/gardenville/eksterior/camellia-render-view-01-versi-01.jpg','output':'generated/gardenville-editorial-hero.png','method':'Built-in imagegen','role':'AI-assisted architectural visualization; not a documentary photo','prompt':'Preserve supplied Gardenville two-storey attached-home architecture and street layout. Improve photoreal material fidelity and soft late-afternoon tropical light. Remove close-up synthetic bicycle people. No text, logos, additional floors, detached mansion, or pools.'}
(ROOT/'assets/generated/README.json').write_text(json.dumps(generated,indent=2),encoding='utf-8')
