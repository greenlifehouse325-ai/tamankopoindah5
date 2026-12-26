import fallbackCatalog from '../../../shared/catalog.json';

export interface SiteData {
  name: string;
  tagline: string;
  phone: string;
  phoneHref: string;
  email: string;
  address: string;
  hours: string[];
  instagram: string;
  maps: string;
  office_lat?: number | null;
  office_lng?: number | null;
  office_maps_url?: string | null;
  marketing: { name: string; phone: string }[];
}

export interface UnitData {
  slug: string;
  name: string;
  building: number | string;
  land: number | string;
  building_label?: string | null;
  land_label?: string | null;
  bedrooms: number | string;
  bathrooms: number | string;
  bedrooms_label?: string | null;
  bathrooms_label?: string | null;
  carports: number | string;
  floors: number | string;
  note?: string | null;
  price_label?: string | null;
  image: string;
  floorplan?: string | null;
}

export interface ClusterData {
  slug: string;
  name: string;
  category: string;
  tagline: string;
  description: string;
  hero: string;
  gallery: string[];
  captions: string[];
  siteplan?: string | null;
  features: string[];
  units: UnitData[];
  source?: string | null;
  label?: string | null;
  availability?: string | null;
  soldUnits?: string[];
  video?: string | null;
  is_featured?: boolean;
}

export interface ArticleData {
  slug: string;
  title: string;
  date: string;
  category: string;
  image: string;
  excerpt: string;
  blocks: { type: string; text: string }[];
  source?: string | null;
  external_source_url?: string | null;
  focal_position?: string | null;
  editorial_slot?: string | null;
  readingMinutes: number;
}

export interface FacilityData {
  slug: string;
  name: string;
  label: string;
  description: string;
  image: string;
  items: string[];
}

export interface BrochureData {
  slug: string;
  cluster_slug?: string | null;
  title: string;
  subtitle?: string | null;
  file_path: string;
  cover_path?: string | null;
  unit_page_map?: Record<string, number>;
  pages: number;
  size_label: string;
  edition: string;
}

export interface VideoData {
  slug: string;
  title: string;
  duration: string;
  poster_path: string;
  video_path: string;
}

export interface DestinationData {
  facility_slug: string;
  label: string;
  address: string;
  query: string;
  place_id?: string | null;
  image: string;
  alt: string;
  position?: string | null;
  is_wide?: boolean;
}

export interface LandmarkData {
  facility_slug: string;
  nearby: [string, string][];
  extra: string;
  caption: string;
}

export interface HandoverChapterData {
  slug: string;
  title: string;
  image_key: string;
  video_slug?: string | null;
  start_seconds?: number;
}

export interface EstateGalleryData {
  group_label: string;
  image_key: string;
  caption?: string;
}

export interface PageHeroData {
  page_key: string;
  image_key: string;
  portrait_path?: string | null;
  alt_text: string;
}

export interface MapPinData {
  slug: string;
  name: string;
  pos_x: number;
  pos_y: number;
  info: string;
  target_url?: string | null;
  target_label?: string | null;
  is_3d_entry?: boolean;
}

export interface PageSectionData {
  section_key: string;
  items: unknown;
}

export interface RedirectData {
  source_path: string;
  destination_path: string;
  permanent: boolean;
}

export interface FaqData {
  question: string;
  answer: string;
  link_label?: string | null;
  link_href?: string | null;
}

export interface ExportCatalog {
  site: SiteData;
  clusters: ClusterData[];
  articles: ArticleData[];
  facilities: FacilityData[];
  brochures?: BrochureData[];
  videos?: VideoData[];
  destinations?: DestinationData[];
  landmarks?: LandmarkData[];
  faqs?: FaqData[];
  redirects?: RedirectData[];
  handoverChapters?: HandoverChapterData[];
  estateGallery?: EstateGalleryData[];
  pageHeroes?: PageHeroData[];
  mapPins?: MapPinData[];
  pageSections?: PageSectionData[];
}

async function fetchCatalog(): Promise<{ data: ExportCatalog; mode: 'api' | 'fallback' }> {
  const apiBase = (process.env.API_URL ?? process.env.PUBLIC_API_URL ?? '').replace(/\/$/, '');
  if (apiBase) {
    try {
      const res = await fetch(`${apiBase}/api/v1/export/catalog`, {
        signal: AbortSignal.timeout(3000),
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const json = (await res.json()) as ExportCatalog;
        if (json?.site?.phoneHref && Array.isArray(json.site.marketing) && Array.isArray(json.site.hours) &&
            Array.isArray(json.facilities) && Array.isArray(json.clusters) && Array.isArray(json.articles)) {
          return { data: json, mode: 'api' };
        }
      }
    } catch {
      // Offline API falls back cleanly to local shared/catalog.json.
    }
  }
  return { data: fallbackCatalog as unknown as ExportCatalog, mode: 'fallback' };
}

const loaded = await fetchCatalog();

export const dataSourceMode = loaded.mode;
export const catalogData: ExportCatalog = loaded.data;
