import catalog from '../../../shared/catalog.json';

export const { site, articles, facilities } = catalog;
export type Article = typeof articles[number];
// Pilihan editorial harus tetap mengarah ke artikel yang sama saat berita baru masuk.
function story(slug: string) {
  const found = articles.find(article => article.slug === slug);
  if (!found) throw new Error('Artikel tidak ditemukan ' + slug);
  return found;
}
export const picks = {
  cables:story('tren-perumahan-saluran-kabel-bawah-tanah'),
  neighborhood:story('waktunya-beralih-ke-hunian-terbaik-di-taman-kopo-indah'),
  festival:story('kirab-budaya-cap-go-meh-di-kabupaten-bandung-disambut-meriah'),
  waste:story('sampurasun-wargi-margaasih'),
  ownership:story('alasan-pentingnya-sertifikat-hak-milik'),
  flexible:story('ciptakan-rumah-impian-dalam-gaya-hidup-modern'),
  interior:story('desain-interior-perumahan-taman-kopo-indah'),
  survey:story('kriteria-perumahan-ideal'),
  upkeep:story('merawat-rumah-sebagai-investasi-jangka-panjang'),
  choices:story('miliki-hunian-yang-tepat-panduan-memilih-rumah-impian'),
  rent:story('pilih-mana-sewa-vs-beli-rumah'),
  renovation:story('tips-renovasi-rumah-untuk-hemat-anggaran'),
};
export const homes = catalog.clusters.filter(item => item.category === 'residential');
export const shops = catalog.clusters.filter(item => item.category === 'commercial');
export type Cluster = typeof homes[number];
export const isSold = (place: Cluster, unit?: Cluster['units'][number]) =>
  place.availability === 'Sudah terjual' || !!(unit && (place.soldUnits as string[]).includes(unit.slug));
export const cluster = (slug: string) => {
  const match = catalog.clusters.find(item => item.slug === slug);
  if (!match) throw new Error('Klaster tidak ditemukan ' + slug);
  return match;
};
export const photo = (file: string, width = 960) =>
  '/images/' + file.replace(/\.(png|jpe?g|webp)$/i, '') + '.' + width + '.webp';
export const area = (value: number | string) =>
  (typeof value === 'number' ? value.toLocaleString('id-ID') : value.replace('/', ' atau ')) + ' m²';
export const clusterUrl = (place: Cluster, unit?: string) =>
  '/cluster/' + place.slug + '/' + (unit ? '#tipe-' + unit : '');
export const facilityUrl = (item: typeof facilities[number]) => '/pengelolaan/' + item.slug + '/';
export const whatsapp = (text:string, person=site.marketing[0]) =>
  'https://wa.me/'+person.phone+'?text='+encodeURIComponent('Halo '+person.name+', '+text);
export const mapsSearch = (query:string) => 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query+', Bandung');
export const articleUrl = (article: Article) => '/berita/' + article.slug + '/';
const dateFormat = new Intl.DateTimeFormat('id-ID', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
export const dateText = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));
