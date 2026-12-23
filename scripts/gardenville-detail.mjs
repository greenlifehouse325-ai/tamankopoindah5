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
  .resize(256,256).linear(1.45,-57).webp({quality:84,smartSubsample:true}).toFile(out);
console.log('Shared surface details',result.size,'bytes');
