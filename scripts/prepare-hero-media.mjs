import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceDir = path.join(root, 'assets/generated/heroes');
const outputDir = path.join(root, 'frontend/public/heroes');
const manifest = JSON.parse(await readFile(path.join(sourceDir, 'manifest.json'), 'utf8'));
await mkdir(outputDir, { recursive: true });
const outputs = await Promise.all(manifest.heroes.map(async hero => {
  const source = path.join(sourceDir, hero.file);
  const metadata = await sharp(source).metadata();
  const files = await Promise.all([960, 1920].map(width =>
    sharp(source).resize({ width }).webp({ quality: 84, effort: 6 })
      .toFile(path.join(outputDir, `${hero.page}.${width}.webp`))
  ));
  return { page: hero.page, source: `${metadata.width}x${metadata.height}`, bytes: files.map(file => file.size) };
}));
console.log(JSON.stringify(outputs, null, 2));
