import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const raw = {width:2048,height:576,channels:3};
const sky = sharp(readFileSync('.astro/site-tests/flora/sky.rgb'),{raw});
for (const width of [2048,1024]) {
  const name = 'frontend/public/media/flora/langit'+(width===1024?'-mobile':'')+'.webp';
  const result = await sky.clone().resize(width,width/4,{fit:'fill'}).webp({quality:80}).toFile(name);
  console.log(name,result.size,'bytes');
}
