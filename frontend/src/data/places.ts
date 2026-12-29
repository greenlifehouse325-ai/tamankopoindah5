import { photo } from './estate';
import { onCatalogChange, type ExportCatalog } from './source';

type Destination = {
  group: string;
  label: string;
  address: string;
  query: string;
  placeId?: string;
  image: string;
  alt: string;
  position?: string;
  wide?: boolean;
};

const fallbackDestinations: Destination[] = [
  {
    group: 'akses-tol',
    label: 'Gerbang Tol Margaasih Timur',
    address: 'Jl. Akses Soroja, Margaasih',
    query: 'Gerbang Tol Margaasih Timur',
    placeId: 'ChIJa3WsClfvaC4RQUmgCT5CqsI',
    image: photo('udara-127'),
    alt: 'Gerbang Tol Margaasih Timur di samping kawasan Taman Kopo Indah',
    position: '20% 50%',
  },
  {
    group: 'kesehatan-pendidikan',
    label: 'RS Maranatha',
    address: 'Dahulu RS Unggul Karsa Medika · Taman Kopo Indah III Blok H-1',
    query: 'RS Maranatha Taman Kopo Indah III',
    placeId: 'ChIJmWUO6R_vaC4REVS7Id74X5Y',
    image: '/images/fasilitas/rs-maranatha.webp',
    alt: 'Gedung perawatan RS Maranatha',
  },
  {
    group: 'kesehatan-pendidikan',
    label: 'Talenta School',
    address: 'Taman Kopo Indah III Blok F-1',
    query: 'Talenta School Taman Kopo Indah III',
    image: '/images/fasilitas/talenta-school.webp',
    alt: 'Gedung dan pintu masuk Talenta School',
    wide: true,
    position: '0% 50%',
  },
  {
    group: 'kebutuhan-harian',
    label: 'Borma',
    address: 'Jl. Taman Kopo Indah II, Rahayu, Margaasih',
    query: 'Borma Toserba Taman Kopo Indah',
    placeId: 'ChIJsacMS2PvaC4Rr5moi1y1l1A',
    image: '/images/fasilitas/borma.webp',
    alt: 'Area belanja di Borma Toserba Taman Kopo Indah',
  },
  {
    group: 'kebutuhan-harian',
    label: 'Griya',
    address: 'Jl. Taman Kopo Indah II, Rahayu, Margaasih',
    query: 'Toserba Griya Taman Kopo Indah',
    placeId: 'ChIJWQRPajrvaC4Ri4LSM7JGDY8',
    image: '/images/fasilitas/griya.webp',
    alt: 'Tampak depan Toserba Griya Taman Kopo Indah',
    position: '50% 17%',
  },
  {
    group: 'kebutuhan-harian',
    label: 'Samsat Outlet',
    address: 'Bank BJB KCP Kopo, Taman Kopo Indah II Blok A1',
    query: 'Samsat Outlet Margaasih Taman Kopo Indah',
    placeId: 'ChIJtYK0YTrvaC4RLbo79pAdrMQ',
    image: '/images/fasilitas/samsat-margaasih.webp',
    alt: 'Pintu masuk Samsat Outlet Margaasih',
  },
  {
    group: 'kebutuhan-harian',
    label: 'Kantor Pos',
    address: 'Ruko Taman Kopo Indah III Blok E No. 25',
    query: 'Kantor Pos Taman Kopo Indah 3',
    placeId: 'ChIJHx8FviPvaC4Rj2niAl0bix4',
    image: '/images/fasilitas/kantor-pos.webp',
    alt: 'Papan nama Kantor Pos Taman Kopo Indah III',
    position: '50% 68%',
  },
];

export let destinations: Destination[] = fallbackDestinations;

type Landmark = { nearby: [string, string][]; extra: string; caption: string };
const fallbackLandmarks: Partial<Record<string, Landmark>> = {
  'ruang-hijau': {
    nearby: [['Gardenville', 'Gardenville Taman Kopo Indah V']],
    extra: 'bermain',
    caption: 'Taman bermain anak',
  },
  olahraga: {
    nearby: [
      ['Kolam renang', 'Kolam renang Taman Kopo Indah'],
      ['Gardenville', 'Gardenville Taman Kopo Indah V'],
    ],
    extra: 'jalur',
    caption: 'Jogging track di Gardenville',
  },
  kuliner: {
    nearby: [
      ['Cari kafe', 'Kafe Taman Kopo Indah'],
      ['Cari restoran', 'Restoran Taman Kopo Indah'],
    ],
    extra: 'soho-makan',
    caption: 'Contoh ruang makan S.O.H.O. Pinewood',
  },
};

export let landmarks: Partial<Record<string, Landmark>> = fallbackLandmarks;

function syncPlaces(next: ExportCatalog) {
  destinations = next.destinations?.length
    ? next.destinations.map((d) => ({
        group: d.facility_slug,
        label: d.label,
        address: d.address,
        query: d.query,
        placeId: d.place_id ?? undefined,
        image: photo(d.image),
        alt: d.alt,
        position: d.position ?? undefined,
        wide: d.is_wide ?? false,
      }))
    : fallbackDestinations;

  landmarks = next.landmarks?.length
    ? Object.fromEntries(
        next.landmarks.map((l) => [
          l.facility_slug,
          { nearby: Array.isArray(l.nearby) ? l.nearby : [], extra: l.extra, caption: l.caption },
        ]),
      )
    : fallbackLandmarks;
}

onCatalogChange(syncPlaces);
