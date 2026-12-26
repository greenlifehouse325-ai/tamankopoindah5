// Run after the Astro build. No database writes or external services required.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { tourSnapshot } from '../frontend/tour-data.mjs';
import { readMesh } from '../frontend/src/scripts/mesh.ts';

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
console.log(meshes.length+' model, format asli dan gzip, berkas terpotong, batas ukuran, dan denah lokal lolos.');

if (process.env.API_URL) {
  const api = await tourSnapshot(process.env.API_URL);
  const keys = Object.keys(api.rooms);
  assert(keys.length>0,'API tidak menyediakan kamera Gardenville yang cocok dengan model lokal');
  console.log(keys.length+' denah dari API, '+Object.values(api.rooms).flat().length+' posisi kamera.');
}
