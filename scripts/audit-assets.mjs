import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const strict = process.argv.includes('--strict');
const dist = join(root,'frontend','dist');
const read = path => readFileSync(path,'utf8');
const sources = JSON.parse(read(join(root,'scripts','photos.json')));
const pages = readdirSync(dist,{recursive:true}).filter(path=>path.endsWith('.html')).sort()
  .map(path=>({route:'/'+path.split(sep).join('/').replace(/index\.html$/,''),html:read(join(dist,path))}));
const used = new Set();
const rows = [];
for (const [key,source] of Object.entries(sources)) {
  const prefix = key==='panorama' ? '/heroes/beranda.' : '/images/'+key+'.';
  const routes = pages.filter(page=>page.html.includes(prefix)).map(page=>page.route);
  assert(routes.length,'Materi tanpa halaman '+source);
  used.add(source);
  rows.push('| '+key+' | '+source+' | '+routes.join(', ')+' |');
}
if (strict) assert.equal(used.size,82,'Periksa jumlah foto dan denah yang berbeda.');
else assert(used.size>=82,'Periksa jumlah foto dan denah yang berbeda.');
const films = readdirSync(join(dist,'media')).filter(name=>name.endsWith('.mp4'));
if (strict) assert.equal(films.length,6);
else assert(films.length>=6);
for(const film of films) assert(pages.some(p=>p.html.includes('/media/'+film)),'Film tanpa pemutar '+film);
const community=readdirSync(join(dist,'images','beranda','galeri-kegiatan')).filter(name=>name.endsWith('.480.webp'));
if (strict) assert.equal(community.length,5);
else assert(community.length>=5);
for (const entry of community) {
  const file='/images/beranda/galeri-kegiatan/'+entry;
  assert(pages.some(p=>p.route==='/' && p.html.includes(file)),'Foto pertemuan tanpa halaman '+entry);
  rows.push('| '+entry.replace('.480.webp','')+' | Arsip galeri kegiatan TKI | / |');
}
const nearby = readdirSync(join(dist,'images','fasilitas')).filter(name=>name.endsWith('.webp'));
if (strict) assert.equal(nearby.length,6);
else assert(nearby.length>=6);
for (const file of nearby) {
  const routes = pages.filter(page=>page.html.includes('/images/fasilitas/'+file)).map(page=>page.route);
  assert(routes.includes('/pengelolaan/') && routes.length>=2,'Foto fasilitas belum terhubung '+file);
  rows.push('| '+file+' | [Sumber foto fasilitas](FASILITAS.md) | '+routes.join(', ')+' |');
}
const report=['# Materi Taman Kopo Indah V','','Sebanyak 82 foto dan denah berasal dari D:\\Asset_web. Lima foto tambahan berasal dari arsip galeri kegiatan TKI dan enam dari [sumber fasilitas](FASILITAS.md).','',
  '| Kunci | Berkas sumber | Halaman |','|---|---|---|',...rows,''];
writeFileSync(join(root,'docs','ASET.md'),report.join('\n'));
console.log(used.size+' sumber foto dan denah, '+community.length+' foto kegiatan, '+nearby.length+' foto fasilitas, '+films.length+' film terhubung.');
