// Publish a matched set of floor-1 assets. Keep .blend and full renders offline.
import { copyFileSync,readFileSync,writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';

const stage = '.astro/site-tests/flora';
const output = 'frontend/public/media/flora';
const mesh = readFileSync(stage+'/studio/floor1.bin');
const raw = {width:2048,height:2048,channels:3};
const light = sharp(readFileSync(stage+'/studio/floor1-cycles.rgb'),{raw});
const mood = sharp(readFileSync(stage+'/studio/floor1.mood'),{raw});
const [large,small,lighting,dining,living] = await Promise.all([
  light.clone().webp({quality:84}).toBuffer(),
  light.clone().resize(1024).webp({quality:83,effort:6}).toBuffer(),
  mood.resize(1024).webp({quality:85,effort:6,smartSubsample:true}).toBuffer(),
  ...[0,1].map(n=>sharp(stage+'/master-'+n+'.png').resize(960,720).webp({quality:86}).toBuffer())
]);
const bytes = gzipSync(mesh,{level:9}).length+small.length+lighting.length;
console.log('Mobile ground floor, packed mesh + two atlases:',bytes,'bytes');
// The previous ground floor weighed 669,319 bytes on mobile.
if(bytes>669319)throw new Error('Check mobile asset budget before publishing');
writeFileSync(output+'/floor1.bin',mesh);
writeFileSync(output+'/floor1.webp',large);
writeFileSync(output+'/floor1-mobile.webp',small);
writeFileSync(output+'/floor1-mood.webp',lighting);
writeFileSync('frontend/public/images/flora-studio-makan.960.webp',dining);
writeFileSync('frontend/public/images/flora-studio-tamu.960.webp',living);
copyFileSync(stage+'/studio/floor1-cycles.rgb',stage+'/floor1.rgb');
copyFileSync(stage+'/studio/floor1.mood',stage+'/floor1.mood');
