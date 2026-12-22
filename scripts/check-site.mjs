import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Uji HTML hasil build tanpa memasang alat pengujian di server Vercel.
const root = fileURLToPath(new URL('../frontend/dist/', import.meta.url));
const catalog = JSON.parse(readFileSync(new URL('../shared/catalog.json', import.meta.url), 'utf8'));
const paths = ['/', '/hunian/', '/komersial/', '/pengelolaan/', '/berita/', '/kontak/',
  ...catalog.clusters.map(c => '/cluster/' + c.slug + '/'),
  ...catalog.facilities.map(f => '/pengelolaan/' + f.slug + '/'),
  ...catalog.articles.map(a => '/berita/' + a.slug + '/'), '/404.html'];
const pages = new Map(paths.map(path => {
  const file = join(root, path, path.endsWith('/') ? 'index.html' : '');
  const html = readFileSync(file, 'utf8');
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, path + ' perlu satu judul utama');
  const head = html.slice(0, html.indexOf('</head>'));
  const css = Array.from(head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi), m => m[1]).join('\n');
  assert(css.includes('.home-nav') && css.includes('.skip-link'), path + ' tanpa CSS utama di HTML');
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
    const footer=html.slice(html.indexOf('<footer class="tki-footer"'));
    assert(footer.includes('id="tim"'),path + ' tanpa kontak langsung');
    for (const {phone} of catalog.site.marketing) assert(footer.includes('https://wa.me/'+phone+'?'),path+' tanpa WhatsApp '+phone);
  }
  const contacts = html.match(/<details class="quick-chat"[\s\S]*?<\/details>/)?.[0];
  assert(contacts?.includes('<summary'),path+' tanpa pilihan WhatsApp');
  for(const {phone} of catalog.site.marketing) assert(contacts.includes('https://wa.me/'+phone+'?'),path+' tanpa kontak '+phone);
  const base = new URL(path, 'https://tki.test');
  // Long-lived browser caching is safe only when the URL changes with the file.
  for (const [asset] of html.matchAll(/\/(?:brand|heroes|images|media)\/[\w./-]+\.(?:webp|mp4|png)(?:\?v=[\da-f]+)?/g)) {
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
for (const path of paths.slice(0,6)) {
  const html = pages.get(path);
  assert(html.includes('page-hero--sky'));
  assert(!html.includes('hero-photo-note'), path+' masih memuat keterangan hero lama');
  assert(html.includes('.portrait.webp'),path+' tanpa hero ponsel');
  const main = html.split('<main')[1].split('</main>')[0];
  assert((main.match(/<section\b/g) ?? []).length >= (path==='/kontak/' ? 4 : 9), 'Bagian halaman hilang ' + path);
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
for (const id of ['8beakP0fJW8','K50ZyDiiFu4','M3x8fFb-EUg','h1dPFaAEzYg','5fAedBPFfLM','HwRmQ0jpsr0','t_GsEZBDCZE']) {
  assert([...pages.values()].some(html=>html.includes('youtube.com/watch?v='+id)), 'Video YouTube hilang '+id);
}
for (const name of ['sommerville','tradepoint','rumah-contoh','gardenville','gardenville-2024','edelweiss']) {
  const file = '/media/' + name + '.mp4';
  assert(files.has(file) && statSync(join(root,file)).size>1024, 'Video tidak ditemukan ' + file);
}
console.log(pages.size + ' halaman, ' + links + ' tautan internal, ' + files.size + ' aset tersedia.');
