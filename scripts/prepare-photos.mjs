// node scripts/prepare-photos.mjs D:\Asset_web
import sharp from 'sharp';
import {mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
const root=process.argv[2] || 'D:/Asset_web';
const sources=JSON.parse(readFileSync(new URL('./photos.json',import.meta.url),'utf8'));
const dest='frontend/public';
for(const dir of ['images','heroes','brand']) mkdirSync(join(dest,dir),{recursive:true});
const load=key=>sharp(join(root,sources[key])).rotate().flatten({background:'white'});
// The December plan contains the twin palms on white. Preserve the green outlines at both sizes.
const mark=await load('peta-gardenville').extract({left:64,top:55,width:93,height:104}).removeAlpha().raw().toBuffer();
const pixels=Buffer.alloc(93*104*4);
for(let i=0;i<93*104;i++){
  pixels.writeUInt32BE(0x476d39ff,i*4);
  pixels[i*4+3]=Math.max(0,Math.min(255,Math.round((mark[i*3+1]-mark[i*3+2])*255/75)));
}
for(const [suffix,width] of [['',88],['-small',44]]){
  await sharp(pixels,{raw:{width:93,height:104,channels:4}}).resize(width).webp({lossless:true}).toFile(join(dest,'brand','tki-mark'+suffix+'.webp'));
}
for(const key of Object.keys(sources)){
  if(process.argv.includes('--covers-only')) break;
  if(key==='panorama') continue;
  const plan=key.includes('denah')||key==='peta-gardenville';
  const src=load(key);
  for(const width of [480,960,1600]){
    await src.clone().resize({width,withoutEnlargement:true}).webp({quality:plan?91:width===480?77:81}).toFile(join(dest,'images',key+'.'+width+'.webp'));
  }
}
const covers={beranda:'panorama',hunian:'elara-jalan',komersial:'soho-depan',pengelolaan:'udara-143',berita:'udara-186',kontak:'udara-125'};
for(const [name,key] of Object.entries(covers)){
  for(const width of [960,1920,'portrait']){
    const photo=load(key);
    if(width==='portrait')photo.resize(800,1280,{fit:'cover',position:'centre',withoutEnlargement:true});
    else photo.resize({width,withoutEnlargement:true});
    await photo.webp({quality:name==='beranda'?86:key.startsWith('udara-')?69:80}).toFile(join(dest,'heroes',name+'.'+width+'.webp'));
  }
}
