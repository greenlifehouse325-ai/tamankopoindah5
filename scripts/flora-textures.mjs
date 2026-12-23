// Bake the light map and a tile of procedural fog used only during the zoom transition.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
const out = 'frontend/public/media/flora';
await sharp(readFileSync('.astro/site-tests/flora/light.rgb'),{raw:{width:2048,height:2048,channels:3}})
  .webp({quality:83}).toFile(out+'/light.webp');

await sharp(readFileSync('.astro/site-tests/flora/light.rgb'),{raw:{width:2048,height:2048,channels:3}})
  .resize(1024,1024).webp({quality:87}).toFile(out+'/light-mobile.webp');

for (const floor of ['floor1','floor2','elara','calista','edelweiss','peony']){
  const input=sharp(readFileSync('.astro/site-tests/flora/'+floor+'.rgb'),{raw:{width:2048,height:2048,channels:3}});
  await input.clone().webp({quality:84}).toFile(out+'/'+floor+'.webp');
  await input.clone().resize(1024).webp({quality:87}).toFile(out+'/'+floor+'-mobile.webp');
}

for (const home of ['elara','edelweiss','calista','peony','flora']){
  const levels=home==='elara'?['1']:home==='flora'?['open']:['1','2','open'];
  for(const level of levels){
    const file=home+'-'+level;
    const width=level==='open'?2048:1024;
    const atlas=ext=>sharp(readFileSync('.astro/site-tests/flora/'+file+'.'+ext),{raw:{width,height:1024,channels:3}});
    await atlas('rgb').webp({quality:86}).toFile(out+'/'+file+'.webp');
    await atlas('rgb').resize(width/2).webp({quality:88}).toFile(out+'/'+file+'-mobile.webp');
    await atlas('mood').resize(width/2).webp({quality:90,smartSubsample:true}).toFile(out+'/'+file+'-mood.webp');
  }
}
// RGB stores the warm-light mask, afternoon sun, and morning sun (indoors) or ambient visibility (outside).
for(const scene of ['flora','floor1','floor2','elara','calista','edelweiss','peony']){
  await sharp(readFileSync('.astro/site-tests/flora/'+scene+'.mood'),{raw:{width:2048,height:2048,channels:3}})
    .resize(1024).webp({quality:89,smartSubsample:true}).toFile(out+'/'+scene+'-mood.webp');
}
await sharp(readFileSync('.astro/site-tests/flora/jalan.rgb'),{raw:{width:2048,height:1024,channels:3}})
  .webp({quality:68}).toFile(out+'/jalan.webp');
await sharp(readFileSync('.astro/site-tests/flora/jalan.rgb'),{raw:{width:2048,height:1024,channels:3}})
  .resize(1024).webp({quality:74}).toFile(out+'/jalan-mobile.webp');

const width=720, height=480, pixels=Buffer.alloc(width*height*4);
let seed=755;
const table=Float32Array.from({length:65536},()=>((seed=seed*16807%2147483647)/2147483647)-.5);
const smooth=x=>x*x*(3-2*x);
const clamp=x=>Math.max(0,Math.min(x,1));
const mix=(x,y,a)=>x+(y-x)*a;
const noise=(x,y)=>{
  const i=Math.floor(x),j=Math.floor(y), ax=smooth(x-i),ay=smooth(y-j);
  const sample=(a,b)=>table[(a&255)+((b&255)<<8)];
  return mix(mix(sample(i,j),sample(i+1,j),ax),mix(sample(i,j+1),sample(i+1,j+1),ax),ay);
};
for(let j=0;j<height;j++) for(let i=0;i<width;i++){
  const x=2*i/width-1,y=2*j/height-1;
  let density=0;
  for(let f=4;f<=256;f*=2) density+=noise(x*f,y*f*.76)/(f**.72);
  const mass=(cx,cy,rx,ry)=>1-((x-cx)/rx)**2-((y-cy)/ry)**2;
  const volume=Math.max(mass(0,.1,.88,.55),mass(-.38,-.02,.34,.55),mass(.23,-.08,.51,.68),mass(-.1,-.42,.25,.37));
  const light=clamp(.78-y*.6+density*1.65);
  const offset=(i+width*j)*4;
  pixels[offset]=194+61*light;
  pixels[offset+1]=215+40*light;
  pixels[offset+2]=233+22*light;
  pixels[offset+3]=255*smooth(clamp(volume*1.25+density*2.1+.03))*smooth(clamp((1-Math.max(Math.abs(x),Math.abs(y)))*7));
}
await sharp(pixels,{raw:{width,height,channels:4}}).webp({quality:75,alphaQuality:68}).toFile(out+'/cloud.webp');

// A single, mipmapped cutout shared by the crowns and hedges in the street scene.
const rand=()=>(seed=seed*16807%2147483647)/2147483647;
let leaves='';
for(let i=0;i<870;i++){
  const theta=i*2.39996, radius=115*Math.sqrt((i+.5)/870)*(.57+.43*rand());
  const x=128+radius*Math.cos(theta), y=128+radius*Math.sin(theta);
  const shade=Math.round(Math.min(255,76+rand()*123+radius*.35));
  const length=5+8*rand();
  leaves+='<path fill="rgb('+shade+','+shade+','+shade+')" transform="translate('+x+' '+y+') rotate('+(theta*57.296+110*(rand()-.5))+') scale('+length/10+')" d="M-10 0Q-3 -10 10 0Q-3 8 -10 0"/>';
}
await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">'+leaves+'</svg>'))
  .webp({quality:82,alphaQuality:93}).toFile(out+'/daun.webp');
