// One repeatable texture is shared by every scene. The red, green and blue
// channels store oak fibres, linen weave and mineral surface relief, respectively.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const src = readFileSync('.astro/site-tests/flora/surfaces.gray');
const pixels = Buffer.alloc(512*512*3);
for(let j=0;j<512;j++){
  for(let i=0;i<512;i++){
    const p=(j*512+i)*3, t=j*1024+i;
    pixels[p]=src[t];
    pixels[p+1]=src[t+512];
    pixels[p+2]=Math.round(.71*src[t+524288]+.29*src[t+524800]);
  }
}
const out = 'frontend/public/media/flora/relief.webp';
const result=await sharp(pixels,{raw:{width:512,height:512,channels:3}})
  .linear(1.25,-32).webp({quality:90,smartSubsample:true}).toFile(out);
console.log('Shared surface details',result.size,'bytes');
const maps=sharp(readFileSync('.astro/site-tests/flora/normals.rgb'),{raw:{width:1024,height:1024,channels:3}});
for (const side of [512,1024]){
  const info=await maps.clone().resize(side).webp({quality:91,smartSubsample:true})
    .toFile('frontend/public/media/flora/surface'+(side===512?'-mobile':'')+'.webp');
  console.log('Bump atlas',side,info.size);
}
