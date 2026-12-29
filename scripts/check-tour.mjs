// Run after the Astro build. No database writes or external services required.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { tourSnapshot } from '../frontend/tour-data.mjs';
import { readMesh } from '../frontend/src/scripts/mesh.ts';
import { stairway } from '../frontend/src/scripts/stairs.ts';

const root = new URL('../frontend/dist/media/flora/',import.meta.url);
const meshes = readdirSync(root).filter(name=>name.endsWith('.bin') && !name.endsWith('.packed.bin'));
assert(meshes.length > 0);
for (const name of meshes) {
  const source = readFileSync(new URL(name,root));
  const packed = readFileSync(new URL(name.replace('.bin','.packed.bin'),root));
  for (const data of [source, packed]) {
    const decoded = await readMesh(new Response(data),data===packed,name==='jalan.bin');
    assert.deepEqual(Buffer.from(decoded),source,name);
  }
}
const incomplete = readFileSync(new URL('flora.bin',root)).subarray(0,24);
await assert.rejects(readMesh(new Response(gzipSync(incomplete)),true,false),/Format model/);
await assert.rejects(readMesh(new Response(incomplete,{headers:{'Content-Length':'34000000'}}),false,false),/batas/);
const offline = await tourSnapshot();
assert.equal(Object.keys(offline.grids).length,9);
assert.deepEqual(offline.rooms,{});

// Both stair landings must connect to the main hall, not a planter or void.
let landings=0;
for(const [key,plan] of Object.entries(offline.grids)){
  const level=Number(key.at(-1));
  const stairs=stairway(key,plan.width/40,plan.depth,level);
  if(key==='elara-1'){assert.equal(stairs,undefined);continue}
  assert(stairs,key);
  const route=stairs.journey(true);
  let view=route(0,false);
  for(let tick=0;tick<320 && !view.done;tick++){
    const next=route(16,false);
    assert(Math.hypot(next.x-view.x,next.y-view.y,next.rise-view.rise)<.09,key+' discontinuous');
    assert(Number.isFinite(next.pitch+next.yaw),key);
    view=next;
  }
  assert(view.done && Math.abs(view.rise)<1e-6,key+' landing');
  assert.deepEqual(view,stairs.journey(true)(0,true));
  const {x,y}=view;
  const outward=stairs.journey(false)(0,false).yaw;
  const dx=-Math.sin(outward)*.012,dy=Math.cos(outward)*.012;
  assert(stairs.entering(x-dx/2,y-dy/2,dx,dy),key+' enter');
  assert(!stairs.entering(x,y,-dx,-dy),key+' leave');
  const w=plan.width,h=plan.height,cells=new Uint8Array(w*h);
  let row=0;
  for(const [repeat,...edges] of plan.rows){
    for(let r=0;r<repeat;r++,row++){
      for(let j=0;j<edges.length;j+=2)cells.fill(1,row*w+edges[j],row*w+edges[j+1]);
    }
  }
  const landing=Math.floor(x*40+w/2)+w*Math.floor(y*40+plan.depth*20);
  assert.equal(cells[landing],1,key+' blocked');
  const queue=[landing];
  cells[landing]=2;
  for(const index of queue){
    for(const adjacent of [index-1,index+1,index-w,index+w]){
      if(cells[adjacent]!==1 || (Math.abs(adjacent-index)===1 && Math.floor(adjacent/w)!==Math.floor(index/w)))continue;
      cells[adjacent]=2;
      queue.push(adjacent);
    }
  }
  assert(queue.length>cells.filter(v=>v===1).length,key+' isolated');
  landings++;
}
assert.equal(landings,8);
console.log(landings+' akses tangga tersambung ke lorong.');
console.log(meshes.length+' model, format asli dan gzip, berkas terpotong, batas ukuran, dan denah lokal lolos.');

if (process.env.API_URL) {
  const api = await tourSnapshot(process.env.API_URL);
  const keys = Object.keys(api.rooms);
  assert(keys.length>0,'API tidak menyediakan kamera Gardenville yang cocok dengan model lokal');
  console.log(keys.length+' denah dari API, '+Object.values(api.rooms).flat().length+' posisi kamera.');
}
