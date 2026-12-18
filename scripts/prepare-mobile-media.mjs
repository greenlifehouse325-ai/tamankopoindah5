import { readFile,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

// Run offline with the original photo archive. Vercel serves the generated files.
const root = fileURLToPath(new URL('../',import.meta.url));
const pub = path.join(root,'frontend/public');
const catalog = JSON.parse(await readFile(path.join(root,'shared/catalog.json'),'utf8'));
const {images} = JSON.parse(await readFile(path.join(root,'assets/manifest.json'),'utf8'));
const covers = new Set([
  'peta/peta-kawasan-taman-kopo-indah-v.jpg',
  ...catalog.clusters.map(c=>c.hero),
  ...catalog.facilities.map(f=>f.image),
  ...catalog.articles.map(a=>a.image),
  ...catalog.clusters.map(c=>c.units[0].image),
]);
const thumbs = new Set([
  ...catalog.clusters.flatMap(c=>c.units.map(u=>u.image)),
  ...catalog.articles.map(a=>a.image),
]);
const unitPhotos = new Set(catalog.clusters.flatMap(c=>c.units.map(u=>u.image)));
const gallery = slug=>catalog.clusters.find(c=>c.slug===slug).gallery;
const garden = gallery('gardenville'), grand = gallery('grand-sommerville');
const housingPhotos = new Set([
  garden[7], gallery('sherwood')[5], gallery('blossomville-townhouse')[2],
  catalog.clusters.find(c=>c.slug==='sommerville').hero,
  garden[1], grand[2], garden[5], grand[3],
]);
const widths={};
for (const {file,dimensions} of images) {
  if (!dimensions) continue;
  const source = path.join(root,'assets',file);
  const key = file.replace(/\.\w+$/,'');
  const sizes=[];
  if (covers.has(file) || file.endsWith('-banner.jpg') || file.includes('gardenville/fasilitas/') && !file.endsWith('/kawasan-taman.jpg')) sizes.push(768);
  if (housingPhotos.has(file)) {
    if (!sizes.includes(768)) sizes.push(768);
    sizes.push(640);
  }
  if (thumbs.has(file) || file.startsWith('beranda/')) sizes.push(240);
  if (unitPhotos.has(file)) sizes.push(160);
  if (file.startsWith('ui/ikon-properti/')) sizes.push(64);
  if (file.endsWith('-thumbnail.jpg')) sizes.push(144);
  for (const width of sizes) {
    if (dimensions[0]<width) continue;
    const target=path.join(pub,'images',key+'.'+width+'.webp');
    await sharp(source).rotate().resize({width}).webp({quality:width>=640 ? 76 : 80,effort:5}).toFile(target);
    (widths[key]??=[]).push(width);
  }
}
// Reproduce the central crop of the vertical video player without downloading the full landscape.
await sharp(path.join(root,'assets/cluster/sommerville/eksterior/kawasan-sommerville.jpg'))
  .resize(432,768,{fit:'cover'}).webp({quality:74,effort:6})
  .toFile(path.join(pub,'media/sommerville.webp'));
await sharp(path.join(pub,'brand/tki-square.png')).resize(112).webp({quality:90,effort:6})
  .toFile(path.join(pub,'brand/tki-mark.webp'));
await sharp(path.join(pub,'brand/tki-square.png')).resize(56).webp({quality:90,effort:6})
  .toFile(path.join(pub,'brand/tki-mark-small.webp'));
const livingRoom = 'cluster/gardenville/interior/ruang-tamu-vertikal';
await sharp(path.join(root,'assets',livingRoom+'.jpg')).rotate().resize({width:352})
  .webp({quality:80,effort:5}).toFile(path.join(pub,'images',livingRoom+'.352.webp'));
const diningRoom = 'cluster/grand-sommerville/interior/ruang-makan-dan-halaman';
await sharp(path.join(root,'assets',diningRoom+'.png')).rotate().resize(352,528,{fit:'cover'})
  .webp({quality:74,effort:5}).toFile(path.join(pub,'images',diningRoom+'.352.webp'));
await writeFile(path.join(root,'frontend/src/data/mobile-sizes.json'),JSON.stringify(widths,null,2)+'\n');
console.log('Created',Object.values(widths).flat().length,'mobile image variants, a video poster and a 112px logo.');
