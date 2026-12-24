// Offline material atlas for the WebGL 1 tour. Run from project root.
// CC0, Poly Haven. Only material inputs are fetched, never during a tour.
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import sharp from 'sharp';

const cache='.astro/site-tests/flora/';
mkdirSync(cache,{recursive:true});
async function material(file,source){
  if(!existsSync(cache+file)){
    const response=await fetch('https://dl.polyhaven.org/file/ph-assets/'+source,
      {headers:{'User-Agent':'Gardenville-3D/1.0 offline material baking'}});
    if(!response.ok)throw Error(source+' '+response.status);
    writeFileSync(cache+file,new Uint8Array(await response.arrayBuffer()));
  }
  return sharp(cache+file);
}
const model=async suffix=>{
  const ext=suffix.endsWith('png')?'png':'jpg';
  const file='island_tree_02_'+suffix;
  return material(file,'Models/'+ext+'/1k/island_tree_02/'+file);
};
const bark=await model('branches_diff_1k.jpg');
const leaf=await model('leaves_diff_1k.jpg');
const alpha=await model('leaves_alpha_1k.png');
const mask=await alpha.greyscale().raw().toBuffer();
leaf.joinChannel(mask,{raw:{width:1024,height:1024,channels:1}});
const scanned=await leaf.png().toBuffer();
const variants=[[14,17,139,514],[168,17,181,394],[370,19,129,351],[526,35,141,342],[686,20,155,411],
  [12,646,179,372],[218,590,168,432],[430,631,166,389]];
const defs=(await Promise.all(variants.map(async ([left,top,width,height],i)=>{
  const tile=await sharp(scanned).extract({left,top,width,height}).resize(72,162,{fit:'fill'}).png().toBuffer();
  return '<image id="v'+i+'" width="72" height="162" x="-36" y="-162" xlink:href="data:image/png;base64,'+tile.toString('base64')+'"/>';
}))).join('');
let seed=477;
const r=(a,b)=>a+(b-a)*((seed=seed*16807%2147483647)/2147483647);
function spray(type){
  // Grow lateral shoots off the leader, attach leaves at the petioles. The
  // cutout ends at the edge of the twig so its base stays pinned in wind.
  let markup='';
  const line=(x,y,X,Y,w)=>{markup+='<path d="M'+x+' '+y+' L'+X+' '+Y+'" stroke="#584e2a" stroke-width="'+w+'" stroke-linecap="round"/>'};
  function sprig(x,y,a,length,n){
    for(let j=0;j<n;j++){
      const t=j/n;
      a+=r(-.18,.18);
      const X=x+Math.sin(a)*length/n,Y=y-Math.cos(a)*length/n;
      line(x,y,X,Y,1.3+(1-t)*2.2);
      for(let sign of [-1,1]){
        const angle=a+sign*r(.46,1.48)*(1-t*.28);
        const s=r(.23,.42)*(1.23-t*.34)*(type===0?1.25:1.);
        const shade=r(.64,1.18)*(.72+.36*t);
        const op=shade>1?'screen':'multiply';
        const transform='translate('+X+' '+Y+') rotate('+angle*180/Math.PI+') scale('+s*r(.63,1.34)+' '+s+')';
        const i=Math.floor(r(0,8));
        markup+='<use xlink:href="#v'+i+'" transform="'+transform+'"/>';
        markup+='<use xlink:href="#v'+i+'" transform="'+transform+'" opacity="'+Math.abs(1-shade)+'" style="mix-blend-mode:'+op+'"/>';
      }
      x=X;y=Y;
    }
  }
  let x=256,y=type===0?389:505;
  const count=[9,9,6][type];
  for(let j=0;j<count;j++){
    const t=j/count;
    const X=x+r(-13,13),Y=y-(type===0?242:355)/count;
    line(x,y,X,Y,8*(1-t)+2);
    for(const sign of [-1,1]){
      let a=sign*r(.65,1.26)*(1-.25*t);
      if(type===0 && j<4)a=sign*r(1.56,2.38);
      const length=(type===2?150:185)*(.77+.23*Math.sin(t*Math.PI))*r(.74,1.07);
      sprig(X,Y,a,length,type===2?5:8);
    }
    x=X;y=Y;
  }
  sprig(x,y,.04,91,5);
  return sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="512" height="512"><defs>'+defs+'</defs><g transform="'+(type===0?'translate(37 39) scale(.85 .87)':'translate(13 34) scale(.94 .93)')+'">'+markup+'</g></svg>'))
    .linear([1.29,1.54,1.48,1],[3,1,8,0]).png().toBuffer();
}
const cells=[];
for(let i=0;i<3;i++)cells.push(await spray(i));
cells.push(await bark.resize(512).png().toBuffer());
for(const key of ['asphalt_02','leafy_grass','pavement_02']){
  const map=await material(key+'.jpg','Textures/jpg/1k/'+key+'/'+key+'_diff_1k.jpg');
  cells.push(await map.resize(504).extend({extendWith:'repeat',top:4,bottom:4,left:4,right:4}).png().toBuffer());
}
cells.push(await sharp(scanned).extract({left:168,top:17,width:181,height:394}).resize(512,512,{fit:'fill'}).png().toBuffer());
const atlas=await sharp({create:{width:2048,height:1024,channels:4,background:'#00000000'}})
  .composite(cells.map((input,i)=>({input,left:(i%4)*512,top:Math.floor(i/4)*512}))).png().toBuffer();
for(const width of [1024,2048]){
  const file='frontend/public/media/flora/daun'+(width===1024?'-mobile':'')+'.webp';
  const result=await sharp(atlas).resize(width).webp({quality:85,alphaQuality:91,smartSubsample:true}).toFile(file);
  console.log(file,result.size);
}
