import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Uji HTML hasil build tanpa memasang alat pengujian di server Vercel.
const root = fileURLToPath(new URL('../frontend/dist/', import.meta.url));
const catalog = JSON.parse(readFileSync(new URL('../shared/catalog.json', import.meta.url), 'utf8'));
const paths = ['/', '/hunian/', '/komersial/', '/pengelolaan/', '/berita/', '/kontak/',
  ...catalog.articles.map(a => '/berita/' + a.slug + '/'), '/404.html'];
const pages = new Map(paths.map(path => {
  const file = join(root, path, path.endsWith('/') ? 'index.html' : '');
  const html = readFileSync(file, 'utf8');
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, path + ' perlu satu judul utama');
  assert(html.includes('rel="stylesheet"') || html.includes('<style'), path + ' tanpa CSS');
  return [path, html];
}));
const files = new Set();
let links = 0;
for (const [path, html] of pages) {
  const base = new URL(path, 'https://tki.test');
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
    for (const value of set.split(',')) files.add(value.trim().split(/\s+/)[0]);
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
assert.match(pages.get('/kontak/'), /data-map-src=/);
assert.match(pages.get('/kontak/'), /id="tulis-pesan"/);
for (const path of ['/hunian/', '/komersial/', '/pengelolaan/', '/berita/']) {
  const html = pages.get(path);
  assert(html.includes('page-hero--sky'));
  assert((html.match(/<section\b/g) ?? []).length >= 8, 'Bagian halaman hilang ' + path);
}
for (const place of catalog.clusters) {
  const page = pages.get(place.category === 'commercial' ? '/komersial/' : '/hunian/');
  for (const unit of place.units) {
    const query = new URLSearchParams({cluster:place.slug,tipe:unit.name}).toString();
    assert(page.replaceAll('&amp;', '&').includes(query), 'Tautan unit hilang ' + unit.name);
  }
}
for (const name of ['sommerville','tradepoint','rumah-contoh']) {
  const file = '/media/' + name + '.mp4';
  assert(files.has(file) && statSync(join(root,file)).size>1024, 'Video tidak ditemukan ' + file);
}
console.log(pages.size + ' halaman, ' + links + ' tautan internal, ' + files.size + ' aset tersedia.');
