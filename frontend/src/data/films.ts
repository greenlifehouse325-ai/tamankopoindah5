import { onCatalogChange, type ExportCatalog } from './source';

export interface FilmEntry {
  title: string;
  duration: string;
  poster: string;
  video: string;
  mobileVideo?: string;
}

// Local architectural film. Keep it available when the CMS refreshes the catalog.
export const elaraTour: FilmEntry = {
  title: 'Elara 3D', duration: '00:18', poster: '/media/elara.webp', video: '/media/elara.mp4',
  mobileVideo: '/media/elara-mobile.mp4',
};

const fallbackFilms: Record<string, FilmEntry> = {
  kawasan: { title: 'Tur kawasan', duration: '02:21', poster: '/media/kawasan.webp', video: '/media/kawasan.mp4' },
  akses: { title: 'Akses jalan', duration: '00:30', poster: '/media/akses.webp', video: '/media/akses.mp4' },
  hunian: { title: 'Hunian', duration: '00:36', poster: '/media/hunian.webp', video: '/media/hunian.mp4' },
  taman: { title: 'Taman', duration: '00:30', poster: '/media/taman.webp', video: '/media/taman.mp4' },
  lingkungan: { title: 'Lingkungan', duration: '00:36', poster: '/media/lingkungan.webp', video: '/media/lingkungan.mp4' },
};

export let films: Record<string, FilmEntry> = fallbackFilms;

function syncFilms(next: ExportCatalog) {
  films = next.videos?.length
    ? Object.fromEntries(
        next.videos
          .filter((v) => v.slug !== 'tradepoint')
          .map((v) => [
            v.slug,
            {
              title: v.title,
              duration: v.duration,
              poster: v.poster_path,
              video: v.video_path,
            },
          ]),
      )
    : fallbackFilms;
  films = { ...films, 'elara-tour': elaraTour };
}

onCatalogChange(syncFilms);
