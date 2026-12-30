import { catalogData, onCatalogChange, type BrochureData, type ExportCatalog } from './source';

export type Brochure = {
  title: string;
  file: string;
  pages: number;
  size: string;
};

const pdf = (id: string, title: string, pages: number, size: string): Brochure => ({
  title,
  file: '/media/brosur/' + id + '.pdf',
  pages,
  size,
});

let apiBrochures: BrochureData[] = catalogData.brochures ?? [];

function bySlug(slug: string, fallback: Brochure): Brochure {
  const rec = apiBrochures.find((b) => b.slug === slug);
  if (!rec) return fallback;
  return {
    title: rec.title,
    file: rec.file_path,
    pages: rec.pages,
    size: rec.size_label,
  };
}

export let gardenville = bySlug('gardenville', pdf('gardenville', 'Gardenville', 13, '6,8 MB'));
export let verona = bySlug('verona', pdf('verona', 'Verona', 2, '11,3 MB'));
export let pinewood = bySlug('pinewood', pdf('pinewood', 'S.O.H.O. Pinewood', 9, '7,8 MB'));
export let map = bySlug('peta-kawasan', pdf('peta-kawasan', 'Peta kawasan', 1, '16,1 MB'));
export let printEditions: Brochure[] = [];
export let publications: {
  id: string;
  cluster: string;
  brochure: Brochure;
  subtitle: string;
  cover: string;
}[] = [];

function syncBrochures(next: ExportCatalog) {
  apiBrochures = next.brochures ?? [];
  gardenville = bySlug('gardenville', pdf('gardenville', 'Gardenville', 13, '6,8 MB'));
  verona = bySlug('verona', pdf('verona', 'Verona', 2, '11,3 MB'));
  pinewood = bySlug('pinewood', pdf('pinewood', 'S.O.H.O. Pinewood', 9, '7,8 MB'));
  map = bySlug('peta-kawasan', pdf('peta-kawasan', 'Peta kawasan', 1, '16,1 MB'));

  const apiPrints = apiBrochures.filter((b) => b.edition === 'print');
  printEditions = apiPrints.length
    ? apiPrints.map((b) => ({ title: b.title, file: b.file_path, pages: b.pages, size: b.size_label }))
    : [
        pdf('gardenville-ringkas', 'Gardenville satu lembar', 2, '1,3 MB'),
        pdf('gardenville-lipat', 'Gardenville lipat', 2, '3,9 MB'),
      ];

  const apiMains = apiBrochures.filter((b) => b.edition === 'main');
  publications = apiMains.length
    ? apiMains.map((b) => ({
        id: b.slug,
        cluster: b.cluster_slug ?? '',
        brochure: { title: b.title, file: b.file_path, pages: b.pages, size: b.size_label },
        subtitle: b.subtitle ?? '',
        cover: b.cover_path || `/images/brosur/${b.slug}.webp`,
      }))
    : [
        {
          id: 'gardenville',
          cluster: 'gardenville',
          brochure: gardenville,
          subtitle: 'Elara, Edelweiss A dan B, Peony C, Calista, serta Flora.',
          cover: '/images/brosur/gardenville.webp',
        },
        {
          id: 'verona',
          cluster: 'grand-sommerville',
          brochure: verona,
          subtitle: 'Denah dan spesifikasi Verona di Grand Sommerville.',
          cover: '/images/brosur/verona.webp',
        },
        {
          id: 'pinewood',
          cluster: 'pinewood-soho',
          brochure: pinewood,
          subtitle: 'Denah tipe Standard dan Hook serta peta kavling.',
          cover: '/images/brosur/pinewood.webp',
        },
      ];
}

onCatalogChange(syncBrochures);

const fallbackUnitPages: Record<string, Record<string, number>> = {
  gardenville: { elara: 9, edelweiss: 4, calista: 7, flora: 8, 'peony-c': 6 },
  'pinewood-soho': { 'office-showroom-house': 4 },
};

export function unitSheet(cluster: string, unit: string) {
  const apiMatch = apiBrochures.find((b) => b.cluster_slug === cluster && b.unit_page_map?.[unit]);
  if (apiMatch?.unit_page_map?.[unit]) {
    return `${apiMatch.file_path}#page=${apiMatch.unit_page_map[unit]}`;
  }
  const page = fallbackUnitPages[cluster]?.[unit];
  if (!page) return undefined;
  const base = cluster === 'gardenville' ? gardenville.file : pinewood.file;
  return `${base}#page=${page}`;
}
