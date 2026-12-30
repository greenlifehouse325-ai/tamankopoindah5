const PUBLIC_SITE_URL =
  (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/$/, '') ??
  'https://website-tki-production.up.railway.app';

/**
 * Mengubah referensi media (URL penuh, path relatif, atau nama kunci seperti "edelweiss" / "taman")
 * menjadi URL thumbnail siap tampil di dashboard admin.
 */
export function resolveMediaThumb(
  ref: string | null | undefined,
  width: 480 | 960 = 480,
): string | null {
  const val = ref?.trim();
  if (!val) return null;
  if (val.startsWith('https://') || val.startsWith('http://')) return val;
  if (val.startsWith('/api/') || val.startsWith('/images/')) return val;
  if (val.startsWith('/')) return `${PUBLIC_SITE_URL}${val}`;
  if (/^[a-zA-Z0-9_-]+$/.test(val)) {
    return `${PUBLIC_SITE_URL}/images/${val}.${width}.webp`;
  }
  return null;
}
