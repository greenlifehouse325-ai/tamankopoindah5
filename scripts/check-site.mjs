import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Uji HTML hasil build tanpa memasang alat pengujian di server Vercel.
const root = fileURLToPath(new URL('../frontend/dist/', import.meta.url));
const strict = process.argv.includes('--strict');
const catalog = JSON.parse(readFileSync(new URL('../shared/catalog.json', import.meta.url), 'utf8'));
const newsPages = Math.max(1, Math.ceil(catalog.articles.length / 12));
const newsCategories = [...new Set(catalog.articles.map(a =>
  a.category.toLocaleLowerCase('id-ID').trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'umum'
))];
const galleryCount = catalog.estateGallery?.length || 33;
const galleryPages = Math.max(1, Math.ceil(galleryCount / 18));
const paths = ['/', '/hunian/', '/komersial/', '/pengelolaan/', '/berita/', '/kontak/',
  '/brosur/', '/peta/', '/katalog/', '/promo/', '/galeri/', '/faq/',
  ...Array.from({ length: galleryPages }, (_, i) => `/galeri/hal/${i + 1}/`),
  ...Array.from({ length: newsPages }, (_, i) => `/berita/hal/${i + 1}/`),
  ...newsCategories.map(slug => `/berita/kategori/${slug}/`),
  ...catalog.clusters.map(c => '/cluster/' + c.slug + '/'),
  ...catalog.facilities.map(f => '/pengelolaan/' + f.slug + '/'),
  ...catalog.articles.map(a => '/berita/' + a.slug + '/'), '/404.html'];
assert(existsSync(join(root, 'sitemap.xml')), 'sitemap.xml tidak ditemukan di dist/');
const pages = new Map(paths.map(path => {
  const file = join(root, path, path.endsWith('/') ? 'index.html' : '');
  const html = readFileSync(file, 'utf8');
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, path + ' perlu satu judul utama');
  assert(!html.includes('class="skip-link"'), path + ' masih memuat tombol lewati navigasi');
  const head = html.slice(0, html.indexOf('</head>'));
  const css = Array.from(head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi), m => m[1]).join('\n');
  assert(css.includes('.home-nav') && css.includes('.home-nav-links'), path + ' tanpa CSS utama di HTML');
  assert(!/<link\b[^>]*rel=["']stylesheet["']/i.test(html), path + ' masih bergantung pada CSS eksternal');
  assert(!/@import\s*(?:url\(|["'])/i.test(css), path + ' masih memuat CSS melalui @import');
  for (const [, url] of css.matchAll(/url\(["']?(\/_astro\/[^"')]+)["']?\)/g)) {
    assert(existsSync(join(root,url)), path + ' referensi CSS tidak tersedia ' + url);
  }
  return [path, html];
}));
const files = new Set();
let links = 0;
for (const [path, html] of pages) {
  if(path!=='/404.html'){
    assert(!html.includes('id="panduan"'),path+' masih memuat bagian tambahan');
    const footer=html.indexOf('<footer class="tki-footer"');
    const team=html.slice(0,footer).match(/<section\b[^>]* id="tim"[^>]*>[\s\S]*?<\/section>/)?.[0];
    assert(footer>0 && team && !html.includes('tki-footer-invite'),path+' perlu kontak terpisah sebelum footer');
    for (const {phone} of catalog.site.marketing) assert(team.includes('https://wa.me/'+phone+'?'),path+' tanpa WhatsApp '+phone);
  }
  const contacts = html.match(/<details class="quick-chat"[\s\S]*?<\/details>/)?.[0];
  assert(contacts?.includes('<summary'),path+' tanpa pilihan WhatsApp');
  for(const {phone} of catalog.site.marketing) assert(contacts.includes('https://wa.me/'+phone+'?'),path+' tanpa kontak '+phone);
  const base = new URL(path, 'https://tki.test');
  // Long-lived browser caching is safe only when the URL changes with the file.
  for (const [asset] of html.matchAll(/(?<![\w.:/])\/(?:brand|heroes|images|media)\/[\w./-]+\.(?:webp|mp4|png|pdf|bin|avif|webm|jpe?g)(?:\?v=[\da-f]+)?/g)) {
    files.add(asset.split('?')[0]);
    assert.match(asset, /\?v=[\da-f]{16}$/, path+' tanpa versi media '+asset);
  }
  for (const [, raw] of html.matchAll(/<(?:a|img|link|script)\b[^>]*?\s(?:href|src)="([^"]+)"/g)) {
    const url = new URL(raw.replaceAll('&amp;', '&'), base);
    if (url.origin !== base.origin) continue;
    if (!pages.has(url.pathname)) {
      assert(!url.pathname.endsWith('/'), 'Rute tidak ditemukan ' + url.pathname);
      files.add(url.pathname);
      continue;
    }
    links++;
    if (url.hash) assert(pages.get(url.pathname).includes('id="' + url.hash.slice(1) + '"'), path + ' → ' + raw);
  }
  for (const [, set] of html.matchAll(/\ssrcset="([^"]+)"/g)) {
    if (set.startsWith('data:image/')) continue;
    for (const value of set.split(',')) files.add(new URL(value.trim().split(/\s+/)[0], base).pathname);
  }
  for (const [tag] of html.matchAll(/<video\b[^>]*>/g)) {
    assert(tag.includes('preload="none"') && !/\ssrc=|autoplay/.test(tag), 'Video dimuat terlalu awal ' + path);
  }
}
for (const file of files) {
  const target = join(root,file);
  assert(existsSync(target) && statSync(target).isFile(), 'Aset tidak ditemukan ' + file);
}
assert.match(pages.get('/404.html'), /name="robots" content="noindex"/);
const floraPages = ['/cluster/gardenville/','/hunian/','/pengelolaan/','/brosur/','/peta/'];
for (const [path,html] of pages) {
  assert.equal(html.includes('id="flora-tour"'),floraPages.includes(path),path+' pemutar Flora tidak sesuai');
  assert(!/<(?:link|img|script)[^>]*\s(?:src|href)="\/media\/flora\//.test(html), path+' memuat model sebelum diminta');
}
const garden = pages.get('/cluster/gardenville/');
assert.match(garden, /id="tipe-flora"(?:(?!<\/article>)[\s\S])*data-flora="detail"/);
const elara = garden.match(/<article id="tipe-elara"[^]*?<\/article>/)?.[0] ?? '';
assert.match(elara, /data-flora="detail"[^>]*data-model="elara"/);
assert.match(elara, /id="film-elara"[^]*?href="\/media\/elara\.mp4\?v=[\da-f]{16}"[^]*?<video\b[^>]*playsinline/);
assert.match(pages.get('/'), /data-file="\/media\/elara\.mp4\?v=[\da-f]{16}"/);
assert.match(pages.get('/brosur/'), /class="area-map"[^]*?data-flora="area"/);
assert.match(garden, /class="block-map"[^]*?data-flora="block"/);
assert.match(pages.get('/hunian/'), /id="klaster"[^]*?id="peta-kawasan"[^]*?class="atlas"[^]*?id="daftar-unit"/);
const [catalogue,atlas] = pages.get('/peta/').split('class="atlas"');
const buttons = section => [...section.matchAll(/<button\b[^>]* data-index="(\d+)"[^>]*>/g)];
const options = buttons(catalogue);
assert.equal(new Set(options.map(match=>match[1])).size,10,'Jumlah lokasi pada peta kawasan');
const regular = options.filter(match=>!match[0].includes('data-flora="area"'));
assert.deepEqual(regular.map(match=>match[1]),buttons(atlas).map(match=>match[1]),
  'Nama dan tombol lokasi pada peta harus berpasangan');
assert.equal(options.length-regular.length,Number(atlas.includes('data-flora="area"')),
  'Tombol 3D harus cocok dengan pin Gardenville');
assert.match(garden, /class="enter"[^>]*>Lihat tipe rumah/);
assert.match(pages.get('/'), /href="\/hunian\/#peta-kawasan"[^>]*>Model Rumah</);
assert.match(garden, /class="stroll"[^>]*>Dari jalan</);
const tour = garden.split('id="flora-tour"')[1].split('</dialog>')[0];
assert.match(tour, /class="open-photos"/);
assert.match(tour, /class="tour-film"[^>]*data-file="\/media\/elara\.mp4\?v=[\da-f]{16}"/);
assert.match(tour, /<video id="elara-cinema"[^>]*playsinline[^>]*preload="none"/);
assert.doesNotMatch(tour, /<video[^>]*\ssrc=/);
for(const image of [
  ...['makan','tamu'].map(angle=>'/images/flora-studio-'+angle+'.960.webp'),
  ...['keluarga','makan','kamar'].map(angle=>'/images/elara-'+angle+'.1200.webp'),
]){
  assert(tour.includes('data-image="'+image+'?v=') && existsSync(join(root,image)), image+' tidak tersedia');
  assert(!garden.includes('src="'+image) && !garden.includes('href="'+image), image+' dimuat terlalu awal');
}
assert.deepEqual([...tour.matchAll(/data-step="(-?1)"/g)].map(m=>m[1]),['-1','1']);
for (const time of ['pagi','sore','malam']) assert(tour.includes('data-time="'+time+'"'));
for(const texture of ['relief','langit','langit-mobile','surface','surface-mobile','daun-mobile']){
  const file='/media/flora/'+texture+'.webp';
  assert(tour.includes(file+'?v=') && existsSync(join(root,file)),file+' belum tersedia');
}
const houses=['flora','elara','calista','edelweiss','peony'];
const walkable=JSON.parse(readFileSync(join(root,'../src/data/walkable.json'),'utf8'));
assert.match(tour,/class="move-stick"/);
const floors=['floor1','floor2','elara-1',...houses.slice(2).flatMap(key=>[key+'-1',key+'-2'])];
const sections=houses.filter(key=>key!=='elara').map(key=>key+'-open');
for(const model of [...houses,...floors,...sections,'jalan']){
  assert(garden.includes('/media/flora/'+model+'.bin?v='));
  const mood = '/media/flora/'+(model==='jalan'?'daun':model+'-mood')+'.webp';
  assert(tour.includes(mood+'?v=') && existsSync(join(root,mood)),mood+' belum tersedia');
  for(const size of ['','-mobile']){
    const light = '/media/flora/'+(model==='flora'?'light':model)+size+'.webp';
    assert(garden.includes(light+'?v=') && existsSync(join(root,light)),light+' belum tersedia');
  }
  const mesh = readFileSync(join(root,'media/flora/'+model+'.bin'));
  const packedMesh=readFileSync(join(root,'media/flora/'+model+'.packed.bin'));
  assert(packedMesh.length<mesh.length && gunzipSync(packedMesh).equals(mesh),model+' hasil kompresi tidak sesuai');
  const vertices = mesh.readUInt32LE(0);
  const indices = mesh.readUInt32LE(4)+mesh.readUInt32LE(8);
  const start = 12+vertices*14;
  const hull = mesh.length-start-2*indices;
  const validHull = model==='jalan' ? hull===0 : hull>0 && hull%6===0;
  assert(vertices>0 && vertices<65536 && indices>0 && indices%3===0 && validHull,'Format model salah untuk '+model);
  for(let i=0;i<indices;i++) assert(mesh.readUInt16LE(start+2*i)<vertices,'Indeks segitiga di luar batas untuk '+model);
  if(model==='jalan' || houses.includes(model)){
    const totals=new Map();
    for(let i=0;i<vertices;i++){
      const flag=mesh[12+i*14+13];
      totals.set(flag,(totals.get(flag)??0)+1);
    }
    for(const kind of [20,21,22]) assert(totals.get(kind)>0,model+' kehilangan bagian pohon '+kind);
    if(model==='jalan')assert(totals.has(8) && totals.has(5),'Jalan dan semak harus tetap terlihat');
  }
  if(floors.includes(model) || sections.includes(model)){
    const kinds=new Set(Array.from({length:vertices},(_,i)=>mesh[12+i*14+13]));
    assert(Array.from({length:vertices},(_,i)=>12+14*i).some(i=>mesh[i+13]===0 && mesh[i+10]===11),model+' tanpa material lantai');
    assert(kinds.has(14),model+' tanpa perabot berlapis kain');
    // UVs on upholstery must retain both daylight factors after packing the two floors.
    const sun = [false,false],normals=new Set();
    for(let i=0;i<vertices;i++){
      const offset=12+i*14;
      if(mesh[offset+13]!==14)continue;
      // Low bytes are direct light. The high bytes encode a fabric normal.
      normals.add(mesh[offset+7]*256+mesh[offset+9]);
      if(mesh[offset+6]>0)sun[0]=true;
      if(mesh[offset+8]>0)sun[1]=true;
    }
    assert(normals.size>32,model+' kehilangan detail permukaan kain');
    assert(sun.every(Boolean),model+' tidak memiliki pencahayaan pagi atau sore pada kain');
    assert.equal([11,12,13].some(kind=>kinds.has(kind)),floors.includes(model),model+' salah potongan interior');
  }
  if(floors.includes(model)){
    const plan=walkable[model];
    assert(plan && plan.depth>0 && plan.width>0 && plan.height===Math.round(plan.depth*40),model+' kisi jalan tidak sesuai');
    assert(plan.walls?.length && plan.walls.every(([x,y,X,Y])=>x<X && y<Y),model+' data dinding perlu diperiksa');
    let rows=0,area=0;
    for(const [lines,...edges] of plan.rows){
      assert(lines>0 && !(edges.length%2) && edges.every((x,j)=>x>=0 && x<=plan.width && (!j || edges[j-1]<x)),model+' interval jalan rusak');
      rows+=lines;
      for(let j=1;j<edges.length;j+=2)area+=lines*(edges[j]-edges[j-1]);
    }
    assert(rows===plan.height && area>1600,model+' area jalan tidak sesuai');
    // Room camera positions use the floor plan centre as the local origin.
    for(const axis of [0,2]){
      const points=Array.from({length:vertices},(_,i)=>mesh.readInt16LE(12+i*14+axis));
      assert(Math.abs(Math.min(...points)+Math.max(...points))<100,'Periksa pusat denah '+model);
    }
  }
}
const visits = [...pages.get('/').matchAll(/<a\b[^>]*\shref="([^"]+)"[^>]*>Atur kunjungan/g)];
assert.equal(new Set(visits.map(link => link[1])).size, 1, 'Tautan Atur kunjungan di beranda harus menuju pesan yang sama');
const residential = pages.get('/hunian/').split('</main>')[0];
// An auto-sized lazy image can switch candidates several times as the panel opens.
for (const path of ['/hunian/', '/komersial/']) {
  const panels = pages.get(path).split(' data-panels')[1].split('</section>')[0];
  const images = [...panels.matchAll(/<img\b[^>]*>/g)];
  assert(images.length >= 2, path+' tanpa foto panel');
  for (const [img] of images) {
    assert(img.includes('loading="lazy"') && /\ssizes="(?!auto)[^"]+vw"/.test(img), path+' ukuran sumber gambar panel harus stabil');
  }
}
assert(residential.includes('id="bandingkan"') && residential.lastIndexOf('<section ')===residential.lastIndexOf('<section class="estate-block" id="bacaan"'), 'Urutan blog Hunian salah');
assert.match(pages.get('/kontak/'), /data-map-src=/);
assert.match(pages.get('/kontak/'), /id="tulis-pesan"/);
const library = pages.get('/brosur/');
for (const name of ['gardenville','gardenville-ringkas','gardenville-lipat','verona','pinewood','peta-kawasan']) {
  const pdf = '/media/brosur/'+name+'.pdf';
  const actions = [...library.matchAll(/<a\b[^>]*>/g)].map(m=>m[0]).filter(tag=>tag.includes('href="'+pdf+'?v='));
  assert(actions.some(tag=>tag.includes('target="_blank"') && /rel="noopener(?:\s+noreferrer)?"/.test(tag)), 'Tanpa pratinjau '+pdf);
  assert(actions.some(tag=>tag.includes(' download')), 'Tanpa unduhan '+pdf);
  assert(readFileSync(join(root,pdf)).subarray(0,5).equals(Buffer.from('%PDF-')), 'PDF tidak valid '+pdf);
}
for (const [slug,id] of [['gardenville','gardenville'],['grand-sommerville','verona'],['pinewood-soho','pinewood']]) {
  assert(pages.get('/cluster/'+slug+'/').includes('href="/brosur/#'+id+'"'), 'Tautan brosur hilang '+slug);
}
for (const [route, count] of [
  ['/pengelolaan/', 7], ['/pengelolaan/akses-tol/', 1],
  ['/pengelolaan/kesehatan-pendidikan/', 2], ['/pengelolaan/kebutuhan-harian/', 4],
]) {
  const directory = pages.get(route).split('id="tujuan"')[1]?.split('</section>')[0] ?? '';
  const rows = Array.from(directory.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/g), match => match[1]);
  assert.equal(rows.length, count, route+' jumlah lokasi tidak sesuai');
  for (const row of rows) {
    assert.match(row, /<summary\b[^>]*>[^<]+/, route+' nama fasilitas tidak tersedia');
    assert.match(row, /<img\b[^>]*loading="lazy"[^>]*>[\s\S]*href="https:\/\/www\.google\.com\/maps\/search\//,
      route+' perlu foto sebelum tautan Google Maps');
  }
}
for (const path of paths.slice(0,6)) {
  const html = pages.get(path);
  assert.match(html, /<section class="page-hero(?: |")/);
  assert(!html.includes('hero-photo-note'), path+' masih memuat keterangan hero lama');
  assert(html.includes('.portrait.webp'),path+' tanpa hero ponsel');
  const main = html.split('<main')[1].split('</main>')[0];
  const required = {
    '/':['kawasan','klaster','pertemuan','bacaan'], '/hunian/':['klaster','daftar-unit','bandingkan','interior','bacaan'],
    '/komersial/':['lokasi-usaha','daftar-unit','interior'], '/pengelolaan/':['layanan','fasilitas','peta','tujuan'],
    '/berita/':['sorotan','arsip'], '/kontak/':['tulis-pesan','lokasi'],
  };
  for (const section of required[path]) assert(main.includes('id="'+section+'"'), 'Bagian hilang '+path+'#'+section);
}
for (const place of catalog.clusters) {
  const page = pages.get(place.category === 'commercial' ? '/komersial/' : '/hunian/');
  const url = '/cluster/' + place.slug + '/';
  const detail = pages.get(url);
  assert(page.includes('href="'+url+'"'), 'Tautan klaster hilang '+url);
  const sold = place.availability === 'Sudah terjual';
  assert.equal(detail.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1].includes('Sudah terjual'), sold, 'Status klaster salah '+url);
  for (const unit of place.units) {
    assert(page.includes(url+'#tipe-'+unit.slug), 'Tautan unit hilang ' + unit.name);
    assert(detail.includes('id="tipe-'+unit.slug+'"'), 'Bagian tipe hilang '+unit.name);
    const section = detail.split('id="tipe-'+unit.slug+'"')[1].split('</article>')[0];
    const unitSold = sold || !!place.soldUnits?.includes(unit.slug);
    assert.equal(section.includes('Sudah terjual'),unitSold,'Status tipe salah '+unit.name);
    if(unitSold) assert(!section.includes('https://wa.me/'),'Ajakan membeli tipe terjual '+unit.name);
  }
  for(const file of [place.hero,place.siteplan,...place.gallery,...place.units.flatMap(u=>[u.image,u.floorplan])].filter(Boolean)){
    assert(detail.includes('/images/'+file.replace(/\.\w+$/,'.')), 'Aset klaster hilang '+file);
  }
}
for (const item of catalog.facilities) {
  assert(pages.get('/pengelolaan/').includes('/pengelolaan/'+item.slug+'/'), 'Tautan fasilitas hilang '+item.slug);
}
const home=pages.get('/');
assert(home.includes('id="property-kind"') && home.includes('id="property-cluster"') && home.includes('id="property-unit"'));
assert(home.includes('1987') && home.includes('40 hektare') && !home.includes('tki-tide'));
for(const place of catalog.clusters) {
  if (strict) assert(!place.soldUnits?.length && place.availability!=='Sudah terjual');
  assert(home.includes('/cluster/'+place.slug+'/'));
}
assert(home.includes('Kunjungan dan') && home.includes('serah terima unit') && home.includes('Semakin lengkap, semakin indah.'));
assert(!home.includes('<dialog id="film-room"'));
assert.equal((home.match(/href="\/media\/tradepoint\.mp4\?v=[\da-f]{16}#t=\d+"/g) ?? []).length, 3);
assert.equal((home.match(/<video\b[^>]*\bplaysinline\b/g) ?? []).length, 4);
for (const name of ['akses','taman','lingkungan','hunian','kawasan','tradepoint','elara','elara-mobile']) {
  const file = '/media/' + name + '.mp4';
  assert(files.has(file) && statSync(join(root,file)).size>1024, 'Video tidak ditemukan ' + file);
}
console.log(pages.size + ' halaman, ' + links + ' tautan internal, ' + files.size + ' aset tersedia.');
