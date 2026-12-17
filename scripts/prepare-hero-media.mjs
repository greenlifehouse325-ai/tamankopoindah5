import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceDir = path.join(root, 'assets/generated/heroes');
const outputDir = path.join(root, 'frontend/public/heroes');
const manifest = JSON.parse(await readFile(path.join(sourceDir, 'manifest.json'), 'utf8'));
await mkdir(outputDir, { recursive: true });
// Preserve the former CSS focal points in portrait crops.
const focus = {beranda:32,hunian:36,komersial:50,pengelolaan:42,berita:38,kontak:58};
const outputs = await Promise.all(manifest.heroes.map(async hero => {
  const source = path.join(sourceDir, hero.file);
  const metadata = await sharp(source).metadata();
  const files = await Promise.all([960, 1920].map(width =>
    sharp(source).resize({ width }).webp({ quality: 84, effort: 6 })
      .toFile(path.join(outputDir, `${hero.page}.${width}.webp`))
  ));
  const left = Math.round(1920 * focus[hero.page] / 100) - 512;
  files.push(await sharp(source).resize(1920,960)
    .extract({ left, top:0, width:1024, height:960 })
    .webp({quality:81, effort:6}).toFile(path.join(outputDir, hero.page+'.portrait.webp')));
  return { page: hero.page, source: `${metadata.width}x${metadata.height}`, bytes: files.map(file => file.size) };
}));
console.log(JSON.stringify(outputs, null, 2));
