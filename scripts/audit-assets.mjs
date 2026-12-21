import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root,'assets');
const dist = join(root,'frontend','dist');
const read = path => readFileSync(path,'utf8');
const { images } = JSON.parse(read(join(source,'manifest.json')));
const { clusters } = JSON.parse(read(join(root,'shared','catalog.json')));
const archive = existsSync(join(source, images[0].file));
const pages = readdirSync(dist, {recursive:true})
  .filter(file=>file.endsWith('.html')).sort()
  .map(file=>({path:'/'+file.split(sep).join('/').replace(/index\.html$/,''), html:read(join(dist,file))}));
assert(pages.some(p=>p.path==='/cluster/sommerville/'), 'Jalankan build frontend dahulu.');

function routesFor(url) {
  return pages.filter(p=>p.html.includes(url)).map(p=>p.path);
}
const variants = new Map([
  [26,25], [82,83], [97,96], [98,99], [109,130], [111,110],
]);
function reason(file,n) {
  if(variants.has(n)) return 'Versi lain dari '+images[variants.get(n)-1].file;
  if(n===39) return 'Gambar menunjukkan blok Rosemary dan Clover di Sherwood. Perlu peta Blossomville yang benar.';
  if(n===142) return 'Tanda terjual ditampilkan sebagai teks pada klaster dan tipe yang sesuai.';
  if(file.startsWith('testimoni/')) return 'Avatar tanpa kutipan testimoni yang terverifikasi.';
  if(file.startsWith('ui/')) return 'Kontrol, dekorasi atau font dari antarmuka lama.';
  if(file.startsWith('brand/')) return 'Versi alternatif logo.';
  return 'Perlu ditinjau';
}

const report = images.map(({file,sha256},i)=>{
  if(archive) {
    const hash=createHash('sha256').update(readFileSync(join(source,file))).digest('hex');
    assert.equal(hash,sha256,'Berkas sumber berubah '+file);
  }
  const target = file==='brand/favicon/tki-square.png' ? '/brand/tki-mark.webp' : '/images/'+file.replace(/\.\w+$/,'.');
  const routes=routesFor(target);
  return {file,routes,note:routes.length?'':reason(file,i+1)};
});
const inUse = list=>list.filter(r=>r.routes.length).length;
const lines = [
  '# Penggunaan aset Taman Kopo Indah V', '',
  'Dari '+images.length+' aset pada manifest asli, '+inUse(report)+' memiliki rujukan di HTML hasil build. Sisanya tersimpan di arsip lokal. Satu foto dihitung sekali meskipun memiliki beberapa ukuran WebP.',
  '',
  'Kolom halaman mencakup gambar yang ditampilkan, galeri lipat, dan tautan untuk memperbesar gambar. Sebagian media baru diunduh jika bagian tersebut terlihat atau dibuka.',
  '',
  '## Status penjualan pada 21 Desember 2026', '',
  'Penanda `soldout.png` di [beranda resmi](https://tamankopoindah.co.id/) muncul pada Tradepoint, Pinewood / Redwood, Sommerville, dan Springville. Tradepoint muncul dua kali. Pada [halaman Gardenville](https://tamankopoindah.co.id/cluster/gardenville/), hanya Peony A dan B yang ditandai.',
  '',
  'Katalog mengikuti penanda publik tersebut. Tipe tanpa penanda perlu konfirmasi pemasaran. Saat status berubah, sesuaikan `shared/catalog.json` dan sumber data di `scripts/prepare-content.py`.',
  '',
  '## Klaster', '',
  '| Klaster | Dipakai di situs | Total di folder |',
  '| --- | ---: | ---: |',
  ...clusters.map(c=>{
    const list=report.filter(r=>r.file.startsWith('cluster/'+c.slug+'/'));
    return '| '+c.name+' | '+inUse(list)+' | '+list.length+' |';
  }),
  '', '## Gambar yang disimpan di arsip', '', '| File | Alasan |', '| --- | --- |',
  ...report.filter(r=>!r.routes.length).map(r=>'| '+r.file+' | '+r.note+' |'),
  '', '## Video lokal', '', '| File asli | Versi web | Halaman |','| --- | --- | --- |',
];
for(const name of ['gardenville','gardenville-2024','edelweiss','sherwood','sommerville','tradepoint']){
  const file='/media/'+(name==='sherwood'?'rumah-contoh':name)+'.mp4';
  const locations=routesFor(file);
  assert(locations.length && existsSync(join(dist,file)),file);
  lines.push('| video/'+name.replace('-2024','')+'.mp4 | '+file+' | '+locations.join(', ')+' |');
}
lines.push('', 'Versi panjang Gardenville 2024 diberi keterangan arsip promosi. Lihat [catatan video](VIDEO.md) untuk sumber dan durasi.', '',
  '## Hero', '', '| File sumber | Halaman | Ukuran WebP ponsel |', '| --- | --- | ---: |');
for(const {page,file} of JSON.parse(read(join(source,'generated','heroes','manifest.json'))).heroes){
  const image='/heroes/'+page+'.portrait.webp';
  lines.push('| generated/heroes/'+file+' | '+routesFor(image).join(', ')+' | '+Math.round(readFileSync(join(dist,image)).length/1024)+' KiB |');
}
lines.push('', 'Empat rancangan hero Gardenville terdahulu tetap di arsip lokal. Halaman aktif memakai enam visualisasi di atas.', '',
  '## Daftar gambar aktif', '', '| File asal | Halaman |', '| --- | --- |',
  ...report.filter(r=>r.routes.length).map(r=>'| '+r.file+' | '+(r.routes.length===pages.length?'Semua halaman':r.routes.join(', '))+' |'),
  '', 'Jalankan '+ '\x60node scripts/audit-assets.mjs\x60' +' setelah build untuk memperbarui laporan. Jika folder sumber tersedia, skrip juga mencocokkan SHA-256 seluruh file pada manifest.', '');
const output=join(root,'docs','ASET.md');
writeFileSync(output,lines.join('\n'));
console.log(relative(root,output),inUse(report)+'/'+images.length,'referensi aktif',archive?'· SHA-256 sesuai':'· tanpa arsip lokal');
