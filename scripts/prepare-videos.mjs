// node scripts/prepare-videos.mjs D:\Asset_web
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const base=join(process.argv[2] || 'D:/Asset_web','drone tki','video');
const media='frontend/public/media', stills='frontend/public/images';
for(const dir of [media,stills]) mkdirSync(dir,{recursive:true});
const work=mkdtempSync(join(tmpdir(),'tki-clips-'));
const clip=id=>join(base,id==='preview'?'Drone TKI Preview.mov':'DJI_0'+id+'.MP4');
const run=(...args)=>execFileSync('ffmpeg',['-v','error','-y',...args]);
const reels={
  akses:[135,136,137,138,134,181,183,184,192,193],
  hunian:[151,152,153,154,155,156,157,158,159,160,161,195],
  taman:[171,170,163,167,172,173,174,162,175,196],
  lingkungan:[179,180,177,178,176,182,194,169,168,166,165,164],
  kawasan:['preview'],
};
for(const [name,ids] of Object.entries(reels)){
  const files=[];
  for(const id of ids){
    const file=id+'.mp4';
    run('-ss',id==='preview'?'0':'0.5','-i',clip(id),...(id==='preview'?[]:['-t','3']),...(id==='preview'?['-c:a','aac','-b:a','128k']:['-an']),'-vf','fps=25,scale=720:1280:flags=bicubic,setsar=1','-pix_fmt','yuv420p','-c:v','libx264','-threads','4','-preset','veryfast','-crf','24','-maxrate','2200k','-bufsize','4000k',join(work,file));
    files.push("file '"+file+"'");
  }
  writeFileSync(join(work,'list.txt'),files.join('\n'));
  run('-f','concat','-i',join(work,'list.txt'),'-c','copy','-movflags','+faststart',join(media,name+'.mp4'));
  run('-ss','1','-i',join(media,name+'.mp4'),'-frames:v','1','-quality','76',join(media,name+'.webp'));
  console.log(name,execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',join(media,name+'.mp4')]).toString());
}
for(const [id,key] of [[163,'bermain'],[170,'lapangan'],[171,'taman'],[172,'jalur'],[179,'boulevard']]){
  for(const w of [480,960,1600])run('-ss','1','-i',clip(id),'-frames:v','1','-vf','scale='+w+':-2','-quality','78',join(stills,key+'.'+w+'.webp'));
}
rmSync(work,{recursive:true});
