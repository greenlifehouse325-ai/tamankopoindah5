export const PUBLIC_SITE_URL =
  (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/$/, '') ??
  'https://website-tki-production.up.railway.app';

const LOCAL_DASHBOARD_IMAGES = new Set([
  '/images/hero-tki.webp',
  '/images/hunian-preview.webp',
  '/images/tki-mark.webp',
  '/images/dashboard-hero-art.png',
  '/images/dashboard-hero-art-dark.png',
  '/images/sky-clouds-bg.webp',
  '/images/sky-clouds-dark.webp',
]);

/**
 * Mengubah referensi media (URL penuh, path relatif website publik, atau nama kunci seperti "edelweiss" / "taman")
 * menjadi URL thumbnail siap tampil di dashboard admin.
 */
export function resolveMediaThumb(
  ref: string | null | undefined,
  width: 480 | 960 = 480,
): string | null {
  const val = ref?.trim();
  if (!val) return null;
  if (val.startsWith('https://') || val.startsWith('http://')) return val;
  if (val.startsWith('/api/')) return val;
  if (LOCAL_DASHBOARD_IMAGES.has(val)) return val;
  if (val.startsWith('/')) return `${PUBLIC_SITE_URL}${val}`;
  if (/^[a-zA-Z0-9_-]+$/.test(val)) {
    return `${PUBLIC_SITE_URL}/images/${val}.${width}.webp`;
  }
  return null;
}

/**
 * URL halaman hero pada website publik (file berada di /heroes/<key>.960.webp).
 */
export function resolveHeroThumb(ref: string | null | undefined): string | null {
  const val = ref?.trim();
  if (!val) return null;
  if (val.startsWith('https://') || val.startsWith('http://') || val.startsWith('/api/')) return val;
  if (val.startsWith('/')) return `${PUBLIC_SITE_URL}${val}`;
  if (/^[a-zA-Z0-9_-]+$/.test(val)) {
    return `${PUBLIC_SITE_URL}/heroes/${val}.960.webp`;
  }
  return null;
}
