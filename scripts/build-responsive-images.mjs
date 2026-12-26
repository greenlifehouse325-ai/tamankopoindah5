import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Generates responsive WebP variants (480w, 960w, 1600w, and optional portrait 9:14 crop)
 * for images stored locally in `backend/data/objects` or any specified source folder.
 *
 * Usage:
 *   node scripts/build-responsive-images.mjs <input-image-or-dir> [output-dir] [--portrait]
 */
const args = process.argv.slice(2);
const portrait = args.includes('--portrait');
const positional = args.filter((a) => !a.startsWith('--'));
const inputPath = positional[0];
const outDir = positional[1];

if (!inputPath) {
  console.log('Penggunaan: node scripts/build-responsive-images.mjs <file-atau-folder> [folder-keluaran] [--portrait]');
  process.exit(0);
}

const WIDTHS = [480, 960, 1600];
const VALID_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

async function processFile(srcFile, targetDir) {
  const ext = path.extname(srcFile).toLowerCase();
  if (!VALID_EXT.has(ext)) return null;
  const base = path.basename(srcFile, ext);
  await fs.mkdir(targetDir, { recursive: true });

  const meta = await sharp(srcFile).metadata();
  const variants = {};

  for (const w of WIDTHS) {
    if (meta.width && meta.width < w && w !== WIDTHS[0]) continue;
    const outFile = path.join(targetDir, `${base}.${w}.webp`);
    await sharp(srcFile)
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: w >= 1600 ? 82 : 78 })
      .toFile(outFile);
    variants[String(w)] = path.basename(outFile);
  }

  if (portrait) {
    const outFile = path.join(targetDir, `${base}-portrait.webp`);
    await sharp(srcFile)
      .rotate()
      .resize({ width: 900, height: 1400, fit: 'cover', position: 'centre' })
      .webp({ quality: 80 })
      .toFile(outFile);
    variants.portrait = path.basename(outFile);
  }

  return { file: path.basename(srcFile), width: meta.width ?? null, height: meta.height ?? null, variants };
}

async function main() {
  const stat = await fs.stat(inputPath);
  const results = [];
  if (stat.isDirectory()) {
    const targetDir = outDir ?? path.join(inputPath, 'variants');
    const entries = await fs.readdir(inputPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const res = await processFile(path.join(inputPath, entry.name), targetDir);
      if (res) results.push(res);
    }
  } else {
    const targetDir = outDir ?? path.dirname(inputPath);
    const res = await processFile(inputPath, targetDir);
    if (res) results.push(res);
  }
  console.log(JSON.stringify({ generated: results.length, items: results }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
