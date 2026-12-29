import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function ensurePackedMesh(diskPath) {
  if (!diskPath.endsWith('.bin') || diskPath.endsWith('.packed.bin')) return;
  const target = diskPath.slice(0, -4) + '.packed.bin';
  if (!existsSync(target) && existsSync(diskPath)) {
    writeFileSync(target, gzipSync(readFileSync(diskPath), { level: 9 }));
  }
}

// Generate lossless gzipped copies of every 3D floor/house mesh for SSR builds.
export function buildPackedMeshes(dir) {
  const root = fileURLToPath(dir);
  const floraDir = join(root, 'media', 'flora');
  if (!existsSync(floraDir)) return;
  for (const name of readdirSync(floraDir)) {
    if (name.endsWith('.bin') && !name.endsWith('.packed.bin')) {
      ensurePackedMesh(join(floraDir, name));
    }
  }
}

// Public files keep their original paths. Use the same cache key across pages,
// inline hero styles, srcsets, video playlists and serialized gallery props.
export function versionMedia(dir) {
  const root = fileURLToPath(dir);
  const versions = new Map();
  const localMedia = /(?<![\w.:/])\/(?:brand|heroes|images|media)\/[\w/-]+(?:\.[\w-]+)*\.(?:webp|mp4|png|pdf|bin|avif|webm|jpg|jpeg)\b(?!\?)/g;
  for (const page of readdirSync(root, { recursive: true })) {
    if (!page.endsWith('.html')) continue;
    const file = join(root, page);
    const html = readFileSync(file, 'utf8');
    const versioned = html.replace(localMedia, (assetPath) => {
      if (!versions.has(assetPath)) {
        const diskPath = join(root, assetPath);
        if (!existsSync(diskPath)) {
          return assetPath;
        }
        const bytes = readFileSync(diskPath);
        // Keep the original as a fallback and build one lossless copy per mesh.
        if (assetPath.startsWith('/media/flora/') && assetPath.endsWith('.bin')) {
          writeFileSync(join(root, assetPath.slice(0, -4) + '.packed.bin'), gzipSync(bytes, { level: 9 }));
        }
        versions.set(assetPath, createHash('sha256').update(bytes).digest('hex').slice(0, 16));
      }
      return assetPath + '?v=' + versions.get(assetPath);
    });
    if (html !== versioned) writeFileSync(file, versioned);
  }
}
