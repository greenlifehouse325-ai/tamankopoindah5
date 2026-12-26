import { catalogData, type ArticleData, type ClusterData, type FacilityData, type UnitData } from './source';

export const { site, articles, facilities } = catalogData;
export type Article = ArticleData;
export type Cluster = ClusterData;
export type Unit = UnitData;
export type Facility = FacilityData;

const fallbackArticle: Article = articles[0] ?? {
  slug: 'kabar-kawasan',
  title: 'Kabar Taman Kopo Indah',
  date: '2026-01-01',
  category: 'Kabar kawasan',
  image: 'udara-127',
  excerpt: 'Informasi terbaru dari kawasan Taman Kopo Indah V.',
  blocks: [{ type: 'paragraph', text: 'Informasi terbaru akan segera hadir.' }],
  readingMinutes: 1,
};

function story(slug: string, slot?: string): Article {
  if (slot) {
    const slotted = articles.find((a) => a.editorial_slot === slot);
    if (slotted) return slotted;
  }
  return articles.find((article) => article.slug === slug) ?? fallbackArticle;
}

export const picks = {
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

export const homes = catalogData.clusters.filter((item) => item.category === 'residential');
export const shops = catalogData.clusters.filter((item) => item.category === 'commercial');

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

const dateFormat = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export const dateText = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));
