import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Public files keep their original paths. Use the same cache key across pages,
// inline hero styles, srcsets, video playlists and serialized gallery props.
export function versionMedia(dir) {
  const root = fileURLToPath(dir);
  const versions = new Map();
  const localMedia = /(?<![\w.:/])\/(?:brand|heroes|images|media)\/[\w/-]+(?:\.[\w-]+)*\.(?:webp|mp4|png|pdf|bin)\b(?!\?)/g;
  for (const page of readdirSync(root, {recursive:true})) {
    if (!page.endsWith('.html')) continue;
    const file = join(root, page);
    const html = readFileSync(file, 'utf8');
    const versioned = html.replace(localMedia, path => {
      if (!versions.has(path)) {
        const bytes = readFileSync(join(root, path));
        // Vercel can serve octet streams without HTTP compression. Keep the
        // original as a fallback and build just one lossless copy per mesh.
        if(path.startsWith('/media/flora/') && path.endsWith('.bin')){
          writeFileSync(join(root, path.slice(0,-4)+'.packed.bin'),gzipSync(bytes,{level:9}));
        }
        versions.set(path, createHash('sha256').update(bytes).digest('hex').slice(0,16));
      }
      return path + '?v=' + versions.get(path);
    });
    if (html !== versioned) writeFileSync(file, versioned);
  }
}
