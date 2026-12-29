import { catalogData, onCatalogChange, type ArticleData, type ClusterData, type ExportCatalog, type FacilityData, type UnitData } from './source';

export type Article = ArticleData;
export type Cluster = ClusterData;
export type Unit = UnitData;
export type Facility = FacilityData;

const defaultFallbackArticle: Article = {
  slug: 'kabar-kawasan',
  title: 'Kabar Taman Kopo Indah',
  date: '2026-01-01',
  category: 'Kabar kawasan',
  image: 'udara-127',
  excerpt: 'Informasi terbaru dari kawasan Taman Kopo Indah V.',
  blocks: [{ type: 'paragraph', text: 'Informasi terbaru akan segera hadir.' }],
  readingMinutes: 1,
};

function buildPicks(list: Article[]) {
  const fallback = list[0] ?? defaultFallbackArticle;
  const story = (slug: string, slot?: string): Article => {
    if (slot) {
      const slotted = list.find((a) => a.editorial_slot === slot);
      if (slotted) return slotted;
    }
    return list.find((article) => article.slug === slug) ?? fallback;
  };
  return {
    cables: story('tren-perumahan-saluran-kabel-bawah-tanah'),
    neighborhood: story('waktunya-beralih-ke-hunian-terbaik-di-taman-kopo-indah'),
    festival: story('kirab-budaya-cap-go-meh-di-kabupaten-bandung-disambut-meriah', 'featured_1'),
    waste: story('sampurasun-wargi-margaasih'),
    ownership: story('alasan-pentingnya-sertifikat-hak-milik'),
    flexible: story('ciptakan-rumah-impian-dalam-gaya-hidup-modern'),
    interior: story('desain-interior-perumahan-taman-kopo-indah', 'featured_2'),
    survey: story('kriteria-perumahan-ideal', 'featured_3'),
    upkeep: story('merawat-rumah-sebagai-investasi-jangka-panjang'),
    choices: story('miliki-hunian-yang-tepat-panduan-memilih-rumah-impian'),
    rent: story('pilih-mana-sewa-vs-beli-rumah'),
    renovation: story('tips-renovasi-rumah-untuk-hemat-anggaran'),
  };
}

export let site = catalogData.site;
export let articles = catalogData.articles;
export let facilities = catalogData.facilities;
export let picks = buildPicks(articles);
export let homes = catalogData.clusters.filter((item) => item.category === 'residential');
export let shops = catalogData.clusters.filter((item) => item.category === 'commercial');

function syncEstate(next: ExportCatalog) {
  site = next.site;
  articles = next.articles;
  facilities = next.facilities;
  picks = buildPicks(next.articles);
  homes = next.clusters.filter((item) => item.category === 'residential');
  shops = next.clusters.filter((item) => item.category === 'commercial');
}

onCatalogChange(syncEstate);

export const isSold = (place: Cluster, unit?: Unit) =>
  place.availability === 'Sudah terjual' || Boolean(unit && (place.soldUnits ?? []).includes(unit.slug));

export const cluster = (slug: string): Cluster =>
  catalogData.clusters.find((item) => item.slug === slug) ??
  homes[0] ??
  shops[0] ?? {
    slug,
    name: 'Taman Kopo Indah V',
    category: 'residential',
    tagline: '',
    description: '',
    hero: 'udara-127',
    gallery: [],
    captions: [],
    features: [],
    units: [],
  };

export const photo = (file: string, width = 960) => {
  if (/^(https?:\/\/|\/)/.test(file)) return file;
  return '/images/' + file.replace(/\.(png|jpe?g|webp|avif)$/i, '') + '.' + width + '.webp';
};

export const area = (value: number | string, label?: string | null) => {
  if (label && label.trim()) return label.replaceAll('/', ' atau ') + ' m²';
  return (typeof value === 'number' ? value.toLocaleString('id-ID') : value.replaceAll('/', ' atau ')) + ' m²';
};

export const clusterUrl = (place: Cluster, unit?: string) =>
  '/cluster/' + place.slug + '/' + (unit ? '#tipe-' + unit : '');

export const facilityUrl = (item: Facility) => '/pengelolaan/' + item.slug + '/';

export const whatsapp = (text: string, person = site.marketing?.[0]) => {
  const digits = person?.phone ?? site.phoneHref.replace(/\D/g, '');
  const greeting = person?.name ? 'Halo ' + person.name + ', ' : 'Halo tim Taman Kopo Indah, ';
  return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(greeting + text);
};

export const mapsSearch = (query: string) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query + ', Bandung');

export const articleUrl = (article: Article) => '/berita/' + article.slug + '/';

export const categorySlug = (category: string) =>
  category
    .toLocaleLowerCase('id-ID')
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'umum';

export const categoryUrl = (category: string) => '/berita/kategori/' + categorySlug(category) + '/';

export function articleCategories() {
  const counts = new Map<string, { name: string; slug: string; count: number }>();
  for (const item of articles) {
    const slug = categorySlug(item.category);
    const existing = counts.get(slug);
    if (existing) existing.count++;
    else counts.set(slug, { name: item.category, slug, count: 1 });
  }
  return [...counts.values()];
}

/**
 * Picks homepage featured articles: honours explicit editorial_slot (featured_1/2/3),
 * then automatically backfills with newest published articles so newly created news
 * and promos always surface without manual slot configuration.
 */
export function latestReadingList(count = 3): Article[] {
  const sorted = [...articles].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const chosen: Article[] = [];
  const seen = new Set<string>();
  const push = (item?: Article) => {
    if (!item || seen.has(item.slug)) return;
    seen.add(item.slug);
    chosen.push(item);
  };
  for (const slot of ['featured_1', 'featured_2', 'featured_3']) {
    push(articles.find((a) => a.editorial_slot === slot));
  }
  for (const item of sorted) {
    if (chosen.length >= count) break;
    push(item);
  }
  return chosen.slice(0, count);
}

/**
 * Prioritises featured clusters while bounding homepage rails so the landing page
 * stays calm and readable even when dozens of clusters exist.
 */
export function featuredClusters(list: Cluster[], maxItems = 6): Cluster[] {
  const featured = list.filter((c) => c.is_featured !== false);
  const rest = list.filter((c) => c.is_featured === false);
  return [...featured, ...rest].slice(0, maxItems);
}

export function clusterStatusLabel(place: Cluster, unit?: Unit): string {
  if (isSold(place, unit)) return 'Sudah terjual';
  if (place.availability && place.availability.trim()) return place.availability;
  if (!unit && (place.units ?? []).length === 0) return 'Segera hadir';
  return 'Tersedia';
}

const dateFormat = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export const dateText = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));
