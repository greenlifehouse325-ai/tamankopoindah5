// Rebuild just the two WebGL atlases without modifying any other property.
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

for (const [name, size, quality, mobile, light] of [
  ['elara', 2048, 84, 87, 89],
  ['elara-1', 1024, 86, 88, 90],
]) {
  const out = 'frontend/public/media/flora/' + name;
  const atlas = ext => sharp(readFileSync('.astro/site-tests/flora/' + name + ext), {
    raw: { width: size, height: size, channels: 3 },
  });
  await atlas('.rgb').webp({ quality }).toFile(out + '.webp');
  await atlas('.rgb').resize(size / 2).webp({ quality: mobile }).toFile(out + '-mobile.webp');
  await atlas('.mood').resize(size / 2).webp({ quality: light, smartSubsample: true }).toFile(out + '-mood.webp');
}
