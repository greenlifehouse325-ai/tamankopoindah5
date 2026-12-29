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

function isValidCatalog(json: unknown): json is ExportCatalog {
  if (!json || typeof json !== 'object') return false;
  const c = json as ExportCatalog;
  return Boolean(
    c.site?.phoneHref &&
      Array.isArray(c.site.marketing) &&
      Array.isArray(c.site.hours) &&
      Array.isArray(c.facilities) &&
      Array.isArray(c.clusters) &&
      Array.isArray(c.articles),
  );
}

function getApiBase(): string {
  return (process.env.API_URL ?? process.env.PUBLIC_API_URL ?? '').replace(/\/$/, '');
}

const CATALOG_TTL_MS = 3_000;
let lastFetchedAt = 0;
let lastRawBody = '';
let lastEtag = '';
let inflightRefresh: Promise<void> | null = null;
const listeners: Array<(next: ExportCatalog) => void> = [];

async function fetchCatalog(): Promise<{ data: ExportCatalog; mode: 'api' | 'fallback'; raw: string; etag: string }> {
  const apiBase = getApiBase();
  if (apiBase) {
    try {
      const res = await fetch(`${apiBase}/api/v1/export/catalog`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(3000),
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const raw = await res.text();
        const json = JSON.parse(raw) as unknown;
        if (isValidCatalog(json)) {
          return { data: json, mode: 'api', raw, etag: res.headers.get('etag') ?? '' };
        }
      }
    } catch {
      // Offline API falls back cleanly to local shared/catalog.json.
    }
  }
  return { data: fallbackCatalog as unknown as ExportCatalog, mode: 'fallback', raw: '', etag: '' };
}

const loaded = await fetchCatalog();
if (loaded.mode === 'api') {
  lastFetchedAt = Date.now();
  lastRawBody = loaded.raw;
  lastEtag = loaded.etag;
}

export let dataSourceMode: 'api' | 'fallback' = loaded.mode;
export let catalogData: ExportCatalog = loaded.data;

export function onCatalogChange(listener: (next: ExportCatalog) => void): void {
  listeners.push(listener);
  listener(catalogData);
}

/**
 * Refresh the in-memory catalog in SSR mode with a short 3s TTL, conditional ETag (`304 Not Modified`),
 * single-flight coalescing, and stale-while-revalidate fallback so Dashboard edits appear immediately.
 */
export async function ensureCatalogFresh(force = false): Promise<void> {
  const apiBase = getApiBase();
  if (!apiBase) return;
  const now = Date.now();
  if (!force && now - lastFetchedAt < CATALOG_TTL_MS) return;
  if (inflightRefresh) {
    await inflightRefresh;
    return;
  }

  inflightRefresh = (async () => {
    try {
      const reqHeaders: Record<string, string> = { Accept: 'application/json' };
      if (lastEtag) {
        reqHeaders['If-None-Match'] = lastEtag;
      }
      const res = await fetch(`${apiBase}/api/v1/export/catalog`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(3000),
        headers: reqHeaders,
      });
      if (res.status === 304) {
        lastFetchedAt = Date.now();
        return;
      }
      if (!res.ok) return;
      const raw = await res.text();
      const nextEtag = res.headers.get('etag') ?? '';
      if (raw && raw === lastRawBody) {
        lastFetchedAt = Date.now();
        if (nextEtag) lastEtag = nextEtag;
        return;
      }
      const json = JSON.parse(raw) as unknown;
      if (!isValidCatalog(json)) return;
      lastRawBody = raw;
      if (nextEtag) lastEtag = nextEtag;
      lastFetchedAt = Date.now();
      dataSourceMode = 'api';
      catalogData = json;
      for (const listener of listeners) {
        listener(json);
      }
    } catch {
      // Keep last known good snapshot and retry after TTL.
      lastFetchedAt = Date.now();
    } finally {
      inflightRefresh = null;
    }
  })();

  await inflightRefresh;
}
