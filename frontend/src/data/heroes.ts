import { onCatalogChange, type ExportCatalog } from './source';

const hero = (page: string, alt: string, imageOverride?: string, portraitOverride?: string | null) => {
  if (imageOverride && imageOverride !== `/heroes/${page}.1920.webp`) {
    const custom = /^(?:https?:\/\/|\/)/.test(imageOverride) ? imageOverride : '/images/'+imageOverride+'.1600.webp';
    return {
      image: custom,
      imageSet: undefined,
      portrait: portraitOverride ?? custom,
      sizes: '100vw',
      alt,
    };
  }
  return {
    image: imageOverride ?? `/heroes/${page}.1920.webp`,
    imageSet: `/heroes/${page}.960.webp 960w, /heroes/${page}.1920.webp 1920w`,
    portrait: portraitOverride ?? `/heroes/${page}.portrait.webp`,
    sizes: '100vw',
    alt,
  };
};

function buildHeroes(next: ExportCatalog) {
  const apiMap = new Map((next.pageHeroes ?? []).map((h) => [h.page_key, h]));
  const resolveHero = (page: string, defaultAlt: string) => {
    const rec = apiMap.get(page);
    if (rec) return hero(page, rec.alt_text || defaultAlt, rec.image_key, rec.portrait_path);
    return hero(page, defaultAlt);
  };
  return {
    beranda: resolveHero('beranda', 'Panorama Taman Kopo Indah dengan pegunungan Bandung Selatan di kejauhan'),
    hunian: resolveHero('hunian', 'Deretan rumah Elara di Gardenville'),
    komersial: resolveHero('komersial', 'Tampak depan S.O.H.O. Pinewood'),
    pengelolaan: resolveHero('pengelolaan', 'Jalan lingkungan di antara deretan rumah'),
    berita: resolveHero('berita', 'Pemandangan udara Taman Kopo Indah'),
    kontak: resolveHero('kontak', 'Akses jalan menuju Taman Kopo Indah'),
  };
}

export let heroAssets = buildHeroes({} as ExportCatalog);

onCatalogChange((next) => {
  heroAssets = buildHeroes(next);
});
