// Rebuild the mobile covers after updating the local 1600px originals.
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const catalog = JSON.parse(readFileSync(new URL('../shared/catalog.json', import.meta.url), 'utf8'));
const folder = fileURLToPath(new URL('../frontend/public/images/', import.meta.url));
const keys = new Set([
  ...catalog.clusters.map(place => place.hero),
  ...catalog.facilities.map(place => place.image),
  ...catalog.articles.map(article => article.image),
]);
for (const key of keys) {
  if (!/^[\w-]+$/.test(key)) continue;
  const original = folder + key + '.1600.webp';
  if (statSync(original).size > 300 * 1024) {
    await sharp(original).avif({quality:52,effort:4}).toFile(folder + key + '.1600.avif');
  }
  await sharp(original)
    .resize(768, null, { withoutEnlargement: true })
    .avif({ quality: 47, effort: 5 })
    .toFile(folder + key + '.768.avif');
}

const heroes = new URL('../frontend/public/heroes/', import.meta.url);
for (const name of ['hunian','kontak']) {
  const prefix = fileURLToPath(new URL(name + '.portrait', heroes));
  await sharp(prefix + '.webp').avif({quality:53,effort:5}).toFile(prefix + '.avif');
}
