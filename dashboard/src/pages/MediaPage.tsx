import {
  ArrowUpRight,
  Box,
  Building2,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileBox,
  FileText,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Newspaper,
  PackageCheck,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { AdminModal } from '../components/AdminModal';
import { MediaThumb, PageHeader, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import type { RouteKey } from '../components/AdminShell';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, assetPublicUrl, formatBytes, formatDateTime } from '../lib/api';
import {
  ASSET_FORMAT_META,
  toFriendlyErrorMessage,
  validateUploadFileClient,
} from '../lib/error-messages';
import { resolveHeroThumb, resolveMediaThumb } from '../lib/media-ref';
import type {
  ArticleDetail,
  AssetKind,
  AssetRecord,
  BrochureRecord,
  ClusterDetail,
  CursorPage,
  DestinationRecord,
  EstateGalleryRecord,
  FacilityRecord,
  HandoverChapterRecord,
  LandmarkRecord,
  Model3dRecord,
  PageHeroRecord,
  PresignUploadResponse,
  VideoRecord,
} from '../lib/types';

type FolderId =
  | 'all'
  | 'uploaded'
  | 'clusters'
  | 'facilities'
  | 'articles'
  | 'resources'
  | 'site-content'
  | 'models3d';

interface DriveItem {
  id: string;
  title: string;
  subtitle: string;
  folder: Exclude<FolderId, 'all' | 'uploaded'>;
  source: 'uploaded' | 'website';
  typeLabel: string;
  thumbUrl: string | null;
  mediaUrl: string | null;
  route: RouteKey;
  targetSubTab?: string;
  rawRef: string;
  asset?: AssetRecord;
  isPdf?: boolean;
  isVideo?: boolean;
  is3d?: boolean;
}

interface KindChoice {
  value: AssetKind;
  title: string;
  desc: string;
  icon: typeof ImageIcon;
}

const KIND_CHOICES: KindChoice[] = [
  { value: 'image', title: 'Foto / Galeri', desc: 'WebP, PNG, JPG, AVIF', icon: ImageIcon },
  { value: 'hero', title: 'Banner Hero', desc: 'WebP, PNG, JPG, AVIF', icon: ImageIcon },
  { value: 'floorplan', title: 'Denah Unit', desc: 'Gambar denah lantai', icon: ImageIcon },
  { value: 'pdf', title: 'Brosur PDF', desc: 'Dokumen PDF publik', icon: FileText },
  { value: 'video', title: 'Video', desc: 'MP4, WebM, MOV', icon: Film },
  { value: 'model3d_mesh', title: 'Mesh 3D', desc: 'File .bin / .glb / .gltf', icon: Box },
  { value: 'model3d_packed', title: 'Mesh 3D Ringan', desc: 'File .packed.bin / .gz', icon: PackageCheck },
  { value: 'model3d_texture', title: 'Tekstur 3D', desc: 'Lightmap / mood WebP', icon: ImageIcon },
];

const FOLDERS: Array<{ id: Exclude<FolderId, 'uploaded'>; label: string; icon: typeof FolderOpen }> = [
  { id: 'all', label: 'Semua', icon: HardDrive },
  { id: 'clusters', label: 'Klaster & Rumah', icon: Building2 },
  { id: 'facilities', label: 'Fasilitas', icon: MapPin },
  { id: 'articles', label: 'Berita & Promo', icon: Newspaper },
  { id: 'resources', label: 'Brosur & Video', icon: FileText },
  { id: 'site-content', label: 'Banner & Galeri', icon: Layers },
  { id: 'models3d', label: 'Tur 3D', icon: Box },
];

const KIND_LABEL: Record<string, string> = {
  image: 'Foto',
  hero: 'Hero',
  floorplan: 'Denah',
  pdf: 'PDF',
  video: 'Video',
  model3d_mesh: 'Mesh 3D',
  model3d_packed: 'Mesh Ringan',
  model3d_texture: 'Tekstur 3D',
  cctv_clip: 'Klip CCTV',
  other: 'Lainnya',
};

const STATUS_LABEL: Record<string, string> = {
  active: 'Aktif',
  pending: 'Menunggu verifikasi',
  archived: 'Diarsipkan',
};

type UploadStage = 'idle' | 'presign' | 'put' | 'verify' | 'done';

function inferMime(file: File): string {
  const normalized = file.type.split(';')[0].trim().toLowerCase();
  if (normalized) return normalized;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.gltf')) return 'model/gltf+json';
  if (lower.endsWith('.gz')) return 'application/gzip';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return 'application/octet-stream';
}

// Short cache stops folder/view switching from spamming the API and hitting 429
let connectedCache: { ts: number; items: DriveItem[] } | null = null;
const CONNECTED_TTL_MS = 30_000;

export function MediaPage({ onNavigate }: { onNavigate?: (route: RouteKey) => void }) {
  const { showToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card } = useAdminTheme();
  const canWrite = hasPermission('media:write');
  const canReadContent = hasPermission('content:read');
  const canReadModels = hasPermission('models3d:read');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [websiteItems, setWebsiteItems] = useState<DriveItem[]>(() => connectedCache?.items ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [folder, setFolder] = useState<Exclude<FolderId, 'uploaded'>>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'uploaded' | 'website'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [previewItem, setPreviewItem] = useState<DriveItem | null>(null);

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [kind, setKind] = useState<AssetKind>('image');
  const [file, setFile] = useState<File | null>(null);
  const [prevFileState, setPrevFileState] = useState<{ kind: AssetKind; file: File } | null>(null);
  const [draggingPage, setDraggingPage] = useState(false);
  const [draggingDropzone, setDraggingDropzone] = useState(false);
  const [stage, setStage] = useState<UploadStage>('idle');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadAssets = useCallback(
    async (cursor?: string | null) => {
      try {
        const params = new URLSearchParams({ limit: '50' });
        if (cursor) params.set('cursor', cursor);
        const page = await apiFetch<CursorPage<AssetRecord>>(`/api/v1/admin/media?${params.toString()}`);
        setAssets((prev) => (cursor ? [...prev, ...page.items] : page.items));
        setNextCursor(page.next_cursor);
        setHasMore(page.has_more);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat file server.', 'error');
      }
    },
    [showToast],
  );

  const loadConnectedMedia = useCallback(async (force = false) => {
    if (!force && connectedCache && Date.now() - connectedCache.ts < CONNECTED_TTL_MS) {
      setWebsiteItems(connectedCache.items);
      return;
    }
    const items: DriveItem[] = [];
    const seen = new Set<string>();
    const pushUnique = (entry: DriveItem) => {
      const k = `${entry.folder}:${entry.rawRef}:${entry.title}`;
      if (!entry.rawRef || seen.has(k)) return;
      seen.add(k);
      items.push(entry);
    };

    try {
      const [clusters, facilities, articles, brochures, videos, destinations, landmarks, handovers, gallery, heroes, models] =
        await Promise.all([
          canReadContent ? apiFetch<ClusterDetail[]>('/api/v1/admin/clusters').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<FacilityRecord[]>('/api/v1/admin/facilities').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<ArticleDetail[]>('/api/v1/admin/articles').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<BrochureRecord[]>('/api/v1/admin/brochures').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<VideoRecord[]>('/api/v1/admin/videos').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<DestinationRecord[]>('/api/v1/admin/destinations').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<LandmarkRecord[]>('/api/v1/admin/landmarks').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<HandoverChapterRecord[]>('/api/v1/admin/handover-chapters').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<EstateGalleryRecord[]>('/api/v1/admin/estate-gallery').catch(() => []) : Promise.resolve([]),
          canReadContent ? apiFetch<PageHeroRecord[]>('/api/v1/admin/page-heroes').catch(() => []) : Promise.resolve([]),
          canReadModels ? apiFetch<Model3dRecord[]>('/api/v1/admin/models3d').catch(() => []) : Promise.resolve([]),
        ]);

      for (const c of clusters) {
        if (c.hero) {
          pushUnique({
            id: `cluster-hero-${c.id}`,
            title: c.hero,
            subtitle: `Hero Klaster · ${c.name}`,
            folder: 'clusters',
            source: 'website',
            typeLabel: 'Foto Klaster',
            thumbUrl: resolveMediaThumb(c.hero),
            mediaUrl: resolveMediaThumb(c.hero, 960),
            route: 'clusters',
            rawRef: c.hero,
          });
        }
        if (c.siteplan) {
          pushUnique({
            id: `cluster-sp-${c.id}`,
            title: c.siteplan,
            subtitle: `Siteplan · ${c.name}`,
            folder: 'clusters',
            source: 'website',
            typeLabel: 'Denah',
            thumbUrl: resolveMediaThumb(c.siteplan),
            mediaUrl: resolveMediaThumb(c.siteplan, 960),
            route: 'clusters',
            rawRef: c.siteplan,
          });
        }
        for (const g of c.gallery_items ?? []) {
          pushUnique({
            id: `cluster-gal-${g.id}`,
            title: g.caption || g.image_key,
            subtitle: `Galeri · ${c.name}`,
            folder: 'clusters',
            source: 'website',
            typeLabel: 'Galeri',
            thumbUrl: resolveMediaThumb(g.image_key),
            mediaUrl: resolveMediaThumb(g.image_key, 960),
            route: 'clusters',
            rawRef: g.image_key,
          });
        }
        for (const u of c.units ?? []) {
          if (u.image) {
            pushUnique({
              id: `unit-img-${u.id}`,
              title: u.name,
              subtitle: `Tipe Rumah · ${c.name}`,
              folder: 'clusters',
              source: 'website',
              typeLabel: 'Foto Unit',
              thumbUrl: resolveMediaThumb(u.image),
              mediaUrl: resolveMediaThumb(u.image, 960),
              route: 'clusters',
              rawRef: u.image,
            });
          }
          if (u.floorplan) {
            pushUnique({
              id: `unit-fp-${u.id}`,
              title: `Denah ${u.name}`,
              subtitle: `Denah Unit · ${c.name}`,
              folder: 'clusters',
              source: 'website',
              typeLabel: 'Denah',
              thumbUrl: resolveMediaThumb(u.floorplan),
              mediaUrl: resolveMediaThumb(u.floorplan, 960),
              route: 'clusters',
              rawRef: u.floorplan,
            });
          }
        }
      }

      for (const f of facilities) {
        if (f.image) {
          pushUnique({
            id: `fac-${f.id}`,
            title: f.name,
            subtitle: `Fasilitas · ${f.label}`,
            folder: 'facilities',
            source: 'website',
            typeLabel: 'Foto Fasilitas',
            thumbUrl: resolveMediaThumb(f.image),
            mediaUrl: resolveMediaThumb(f.image, 960),
            route: 'facilities',
            rawRef: f.image,
          });
        }
      }

      for (const a of articles) {
        if (a.image) {
          pushUnique({
            id: `art-${a.id}`,
            title: a.title,
            subtitle: `Berita · ${a.category}`,
            folder: 'articles',
            source: 'website',
            typeLabel: 'Sampul Berita',
            thumbUrl: resolveMediaThumb(a.image),
            mediaUrl: resolveMediaThumb(a.image, 960),
            route: 'articles',
            rawRef: a.image,
          });
        }
      }

      for (const b of brochures) {
        pushUnique({
          id: `bro-${b.id}`,
          title: b.title,
          subtitle: `Brosur PDF · ${b.pages} hlm (${b.size_label})`,
          folder: 'resources',
          source: 'website',
          typeLabel: 'PDF',
          thumbUrl: resolveMediaThumb(b.cover_path || `/images/brosur/${b.slug.replace(/-ringkas$|-lipat$/, '')}.webp`),
          mediaUrl: resolveMediaThumb(b.file_path),
          route: 'resources',
          targetSubTab: 'brochures',
          rawRef: b.file_path,
          isPdf: true,
        });
      }

      for (const v of videos) {
        pushUnique({
          id: `vid-${v.id}`,
          title: v.title,
          subtitle: `Video · ${v.duration}`,
          folder: 'resources',
          source: 'website',
          typeLabel: 'Video',
          thumbUrl: resolveMediaThumb(v.poster_path),
          mediaUrl: resolveMediaThumb(v.video_path),
          route: 'resources',
          targetSubTab: 'videos',
          rawRef: v.video_path,
          isVideo: true,
        });
      }

      for (const d of destinations) {
        if (d.image) {
          pushUnique({
            id: `dest-${d.id}`,
            title: d.label,
            subtitle: `Destinasi · ${d.facility_slug}`,
            folder: 'site-content',
            source: 'website',
            typeLabel: 'Destinasi',
            thumbUrl: resolveMediaThumb(d.image),
            mediaUrl: resolveMediaThumb(d.image, 960),
            route: 'site-content',
            targetSubTab: 'destinations',
            rawRef: d.image,
          });
        }
      }

      for (const l of landmarks) {
        if (l.extra) {
          pushUnique({
            id: `land-${l.id}`,
            title: l.caption || l.facility_slug,
            subtitle: `Landmark · ${l.facility_slug}`,
            folder: 'site-content',
            source: 'website',
            typeLabel: 'Landmark',
            thumbUrl: resolveMediaThumb(l.extra),
            mediaUrl: resolveMediaThumb(l.extra, 960),
            route: 'site-content',
            targetSubTab: 'landmarks',
            rawRef: l.extra,
          });
        }
      }

      for (const h of handovers) {
        if (h.image_key) {
          pushUnique({
            id: `ho-${h.id}`,
            title: h.title,
            subtitle: `Serah Terima · ${h.slug}`,
            folder: 'site-content',
            source: 'website',
            typeLabel: 'Serah Terima',
            thumbUrl: resolveMediaThumb(h.image_key),
            mediaUrl: resolveMediaThumb(h.image_key, 960),
            route: 'site-content',
            targetSubTab: 'handover',
            rawRef: h.image_key,
          });
        }
      }

      for (const g of gallery) {
        if (g.image_key) {
          pushUnique({
            id: `gal-${g.id}`,
            title: g.caption || g.image_key,
            subtitle: `Galeri Kawasan · ${g.group_label}`,
            folder: 'site-content',
            source: 'website',
            typeLabel: 'Galeri',
            thumbUrl: resolveMediaThumb(g.image_key),
            mediaUrl: resolveMediaThumb(g.image_key, 960),
            route: 'site-content',
            targetSubTab: 'gallery',
            rawRef: g.image_key,
          });
        }
      }

      for (const hr of heroes) {
        pushUnique({
          id: `hero-${hr.page_key}`,
          title: `Banner ${hr.page_key}`,
          subtitle: `Hero Halaman · /${hr.page_key === 'beranda' ? '' : hr.page_key}`,
          folder: 'site-content',
          source: 'website',
          typeLabel: 'Hero',
          thumbUrl: resolveHeroThumb(hr.image_key || hr.page_key),
          mediaUrl: resolveHeroThumb(hr.image_key || hr.page_key),
          route: 'site-content',
          targetSubTab: 'heroes',
          rawRef: hr.image_key,
        });
      }

      for (const m of models) {
        const unitMatch = m.unit_slug
          ? clusters.flatMap((c) => c.units).find((u) => u.slug === m.unit_slug)
          : clusters.flatMap((c) => c.units).find((u) => m.slug.toLowerCase().includes(u.slug.toLowerCase()));
        const clusterMatch = m.cluster_slug ? clusters.find((c) => c.slug === m.cluster_slug) : null;
        pushUnique({
          id: `m3d-${m.id}`,
          title: m.title,
          subtitle: `Tur 3D · ${m.cluster_slug ?? m.format}`,
          folder: 'models3d',
          source: 'website',
          typeLabel: 'Tur 3D',
          thumbUrl: resolveMediaThumb(unitMatch?.image || clusterMatch?.hero),
          mediaUrl: resolveMediaThumb(unitMatch?.image || clusterMatch?.hero, 960),
          route: 'models3d',
          rawRef: m.slug,
          is3d: true,
        });
      }

      connectedCache = { ts: Date.now(), items };
      setWebsiteItems(items);
    } catch {
      // Abaikan error parsial agar file server tetap tampil.
    }
  }, [canReadContent, canReadModels]);

  const refreshAll = useCallback(async (manual = false) => {
    setLoading(true);
    try {
      await Promise.all([loadAssets(null), loadConnectedMedia(manual)]);
      if (manual) showToast('Pustaka Foto & File berhasil disegarkan.');
    } finally {
      setLoading(false);
    }
  }, [loadAssets, loadConnectedMedia, showToast]);

  useEffect(() => {
    void refreshAll(false);
  }, [refreshAll]);

  const allItems = useMemo<DriveItem[]>(() => {
    const uploaded: DriveItem[] = assets.map((a) => {
      const targetFolder: Exclude<FolderId, 'all' | 'uploaded'> = a.kind.startsWith('model3d')
        ? 'models3d'
        : a.kind === 'pdf' || a.kind === 'video'
          ? 'resources'
          : a.kind === 'floorplan'
            ? 'clusters'
            : 'site-content';
      const url =
        a.status === 'active' && !a.object_key.startsWith('cctv/')
          ? assetPublicUrl(a.object_key)
          : null;
      return {
        id: `asset-${a.id}`,
        title: a.original_filename,
        subtitle: `${formatBytes(a.actual_size_bytes ?? a.expected_size_bytes)} · ${STATUS_LABEL[a.status] ?? a.status}`,
        folder: targetFolder,
        source: 'uploaded',
        typeLabel: KIND_LABEL[a.kind] ?? a.kind,
        thumbUrl: a.mime_type.startsWith('image/') ? url : null,
        mediaUrl: url,
        route: 'media',
        rawRef: a.id,
        asset: a,
        isPdf: a.kind === 'pdf',
        isVideo: a.kind === 'video',
        is3d: a.kind.startsWith('model3d'),
      };
    });
    return [...uploaded, ...websiteItems];
  }, [assets, websiteItems]);

  const folderCounts = useMemo(() => {
    const map: Record<Exclude<FolderId, 'uploaded'>, number> = {
      all: 0,
      clusters: 0,
      facilities: 0,
      articles: 0,
      resources: 0,
      'site-content': 0,
      models3d: 0,
    };
    for (const item of allItems) {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) continue;
      map.all += 1;
      map[item.folder] += 1;
    }
    return map;
  }, [allItems, sourceFilter]);

  const uploadedCount = assets.length;
  const websiteCount = websiteItems.length;

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (folder !== 'all' && item.folder !== folder) return false;
      if (!q) return true;
      return `${item.title} ${item.subtitle} ${item.typeLabel} ${item.rawRef}`.toLowerCase().includes(q);
    });
  }, [allItems, folder, sourceFilter, search]);

  const openItemSection = (item: DriveItem) => {
    if (!onNavigate) return;
    try {
      if (item.route === 'resources' && item.targetSubTab) {
        window.sessionStorage.setItem('tki_resources_tab', item.targetSubTab);
      }
      if (item.route === 'site-content' && item.targetSubTab) {
        window.sessionStorage.setItem('tki_site_content_tab', item.targetSubTab);
      }
    } catch {
      // ignore storage errors
    }
    onNavigate(item.route);
  };

  const activeChoice = KIND_CHOICES.find((c) => c.value === kind) ?? KIND_CHOICES[0];
  const uploading = stage === 'presign' || stage === 'put' || stage === 'verify';

  const handlePickedFile = (picked: File | null, targetKind = kind) => {
    if (!picked) {
      setFile(null);
      return;
    }
    const validationErr = validateUploadFileClient(targetKind, picked, inferMime(picked));
    if (validationErr) {
      if (file) setPrevFileState({ kind, file });
      setFile(null);
      setStage('idle');
      showToast(validationErr, 'error');
      return;
    }
    if (file) setPrevFileState({ kind, file });
    setFile(picked);
    setStage('idle');
  };

  const onDropPage = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingPage(false);
    if (!canWrite) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      setUploadOpen(true);
      handlePickedFile(dropped);
    }
  };

  const onDropInModal = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDraggingDropzone(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) handlePickedFile(dropped);
  };

  const handleUpload = async () => {
    if (!file) {
      showToast('Pilih file terlebih dahulu.', 'error');
      return;
    }
    const mimeType = inferMime(file);
    const validationErr = validateUploadFileClient(kind, file, mimeType);
    if (validationErr) {
      showToast(validationErr, 'error');
      return;
    }
    try {
      setStage('presign');
      const presign = await apiFetch<PresignUploadResponse>('/api/v1/admin/media/presign-upload', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          filename: file.name,
          mime_type: mimeType,
          size_bytes: file.size,
        }),
      });
      const uploadUrl = presign.upload_url;
      if (!(uploadUrl.startsWith('https://') || uploadUrl.startsWith('http://') || uploadUrl.startsWith('/'))) {
        throw new Error('Skema URL upload tidak diizinkan.');
      }
      setStage('put');
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Upload ke storage gagal (HTTP ${putRes.status}).`);
      }
      setStage('verify');
      await apiFetch(`/api/v1/admin/media/${presign.asset.id}/complete`, { method: 'POST', body: '{}' });
      setStage('done');
      showToast(`"${file.name}" berhasil diunggah dan diverifikasi.`);
      setFile(null);
      setUploadOpen(false);
      await loadAssets(null);
      void refreshStats();
      window.setTimeout(() => setStage('idle'), 500);
    } catch (err) {
      setStage('idle');
      showToast(
        err instanceof Error ? toFriendlyErrorMessage(err.message) : 'File belum berhasil diunggah.',
        'error',
      );
    }
  };

  const handleRetryVerify = async (asset: AssetRecord) => {
    try {
      await apiFetch(`/api/v1/admin/media/${asset.id}/complete`, { method: 'POST', body: '{}' });
      showToast(`"${asset.original_filename}" berhasil diverifikasi.`);
      await loadAssets(null);
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Verifikasi ulang gagal.', 'error');
    }
  };

  const handleCopy = async (id: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      showToast(`${label} disalin.`);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      showToast(`Gagal menyalin ${label.toLowerCase()}.`, 'error');
    }
  };

  const handleDownload = async (asset: AssetRecord) => {
    try {
      const res = await apiFetch<{ download_url: string }>(`/api/v1/admin/media/${asset.id}/download-url`);
      const url = res.download_url;
      if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('/')) {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        throw new Error('Skema URL unduhan tidak diizinkan.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat tautan unduh.', 'error');
    }
  };

  const handleDelete = async (asset: AssetRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus File',
      title: `Hapus "${asset.original_filename}"?`,
      description: 'File akan diarsipkan dan dihapus dari akses publik.',
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/media/${asset.id}`, { method: 'DELETE' });
      showToast('File dihapus.');
      await loadAssets(null);
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus file.', 'error');
    }
  };

  const renderTypeIcon = (item: DriveItem) => {
    if (item.is3d) return <Box className="h-7 w-7 text-tki-bright" />;
    if (item.isPdf) return <FileText className="h-7 w-7 text-rose-500" />;
    if (item.isVideo) return <Film className="h-7 w-7 text-tki-accent-2" />;
    return <ImageIcon className="h-7 w-7 opacity-45" />;
  };

  return (
    <div
      className={`space-y-5 rounded-3xl transition ${draggingPage ? 'ring-2 ring-tki-accent ring-offset-4' : ''}`}
      onDragOver={(e) => {
        if (!canWrite) return;
        e.preventDefault();
        setDraggingPage(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDraggingPage(false);
      }}
      onDrop={onDropPage}
    >
      <PageHeader
        title="Foto & File"
        description="Seluruh media website dan file unggahan server dalam satu drive rapi per folder."
        countLabel={`${allItems.length} file terhubung`}
        actionLabel={canWrite ? 'Upload File' : undefined}
        onAction={
          canWrite
            ? () => {
                setStage('idle');
                setUploadOpen(true);
              }
            : undefined
        }
      />

      {/* Consistent-size Content Folder Cards (Upload Server moved cleanly to Sumber filter below) */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
        {FOLDERS.map((f) => {
          const Icon = f.icon;
          const active = folder === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFolder(f.id)}
              className={`group flex h-[60px] w-full cursor-pointer items-center gap-2.5 rounded-2xl border px-3.5 text-left transition-colors ${
                active
                  ? 'border-tki-ink bg-tki-ink text-white dark:border-white dark:bg-white dark:text-tki-ink'
                  : `${card} hover:border-tki-accent-2 hover:bg-tki-tint/70 dark:hover:border-tki-bright/40`
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-tki-bright dark:text-tki-accent' : 'text-tki-accent dark:text-tki-bright'}`} />
              <div className="min-w-0 leading-tight">
                <p className="truncate text-[11.5px] font-semibold">{f.label}</p>
                <p className={`text-[10.5px] tabular-nums ${active ? 'opacity-75' : 'text-slate-500 dark:text-slate-400'}`}>
                  {folderCounts[f.id]} item
                </p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Compact Toolbar (Search + Dedicated Source Toggle + View Switcher + Refresh) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className={`flex h-10 min-w-[220px] flex-1 items-center gap-2.5 rounded-full px-4 sm:max-w-md ${card}`}>
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama file, klaster, berita, brosur, atau tur 3D..."
            className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Separate Source Filter so Upload Server is not mixed inside content folders */}
          <div className={`inline-flex h-10 items-center gap-0.5 rounded-full p-1 text-[11px] font-semibold ${card}`}>
            {(
              [
                ['all', `Semua (${allItems.length})`],
                ['uploaded', `Upload Server (${uploadedCount})`],
                ['website', `Bawaan Website (${websiteCount})`],
              ] as const
            ).map(([key, text]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSourceFilter(key)}
                className={`h-8 cursor-pointer whitespace-nowrap rounded-full px-3 transition ${
                  sourceFilter === key
                    ? 'bg-tki-ink text-white dark:bg-white dark:text-tki-ink'
                    : 'text-slate-500 hover:text-tki-ink dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {text}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void refreshAll(true)}
            className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-medium transition hover:bg-tki-tint dark:hover:bg-white/10 ${card}`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <div className={`inline-flex h-10 items-center rounded-full p-1 ${card}`}>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Tampilan Grid"
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition ${
                viewMode === 'grid' ? 'bg-tki-ink text-white dark:bg-white dark:text-tki-ink' : 'text-slate-500'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="Tampilan Daftar"
              className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition ${
                viewMode === 'list' ? 'bg-tki-ink text-white dark:bg-white dark:text-tki-ink' : 'text-slate-500'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Drive Content: Grid or List */}
      {visibleItems.length === 0 ? (
        <div className={`flex flex-col items-center justify-center gap-3 rounded-3xl p-14 text-center ${card}`}>
          <FolderOpen className="h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-semibold">
            {sourceFilter === 'uploaded' && assets.length === 0
              ? 'Belum ada file baru yang diunggah ke server'
              : 'Tidak ada file yang cocok'}
          </p>
          <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
            {sourceFilter === 'uploaded'
              ? 'Pilih "Bawaan Website" untuk melihat seluruh gambar, brosur, video, dan model 3D yang aktif di website.'
              : 'Coba ubah kata kunci pencarian atau pilih folder lain di atas.'}
          </p>
          {canWrite && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-tki-ink px-5 py-2.5 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink"
            >
              <Plus className="h-3.5 w-3.5" />
              Upload File Baru
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleItems.map((item) => (
            <article key={item.id} className={`group flex flex-col overflow-hidden rounded-2xl transition hover:border-tki-accent-2 dark:hover:border-tki-bright/40 ${card}`}>
              <button
                type="button"
                onClick={() => setPreviewItem(item)}
                className="relative h-40 w-full cursor-pointer overflow-hidden border-b border-slate-100 bg-slate-100 text-left dark:border-white/[0.06] dark:bg-tki-elev-1"
                title={item.isVideo ? 'Putar video' : item.isPdf ? 'Lihat PDF' : 'Lihat gambar'}
              >
                <MediaThumb
                  src={item.thumbUrl}
                  alt={item.title}
                  className="h-full w-full transition duration-300 group-hover:scale-[1.03]"
                  fallbackIcon={renderTypeIcon(item)}
                  fallbackText={item.typeLabel}
                />
                {item.isVideo && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/40">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-tki-ink shadow-lg">
                      <Play className="ml-0.5 h-5 w-5 fill-current" />
                    </span>
                  </span>
                )}
                <div className="absolute top-2.5 left-2.5">
                  <span className="rounded-full bg-tki-ink/75 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                    {item.typeLabel}
                  </span>
                </div>
                <div className="absolute top-2.5 right-2.5">
                  <StatusPill
                    label={item.source === 'uploaded' ? 'Server' : 'Website'}
                    tone={item.source === 'uploaded' ? 'green' : 'neutral'}
                  />
                </div>
              </button>

              <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <h3 className="truncate text-xs font-bold">{item.title}</h3>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">{item.subtitle}</p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-white/[0.06]">
                  {item.source === 'uploaded' && item.asset ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.id, item.asset!.id, 'ID aset')}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-tki-tint dark:bg-white/[0.06] dark:text-slate-200"
                      >
                        {copiedId === item.id ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                        Salin ID
                      </button>
                      {item.asset.status === 'pending' && canWrite && (
                        <button
                          type="button"
                          onClick={() => void handleRetryVerify(item.asset!)}
                          className="cursor-pointer rounded-lg bg-amber-100 p-1.5 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200"
                          title="Verifikasi ulang"
                        >
                          <RefreshCw className="h-3 w-3" />
                        </button>
                      )}
                      {item.asset.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleDownload(item.asset!)}
                          className="cursor-pointer rounded-lg bg-slate-100 p-1.5 text-slate-700 hover:bg-tki-tint dark:bg-white/[0.06] dark:text-slate-200"
                          title="Unduh"
                        >
                          <Download className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.id, item.rawRef, 'Nama media')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-tki-tint dark:bg-white/[0.06] dark:text-slate-200"
                    >
                      {copiedId === item.id ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      Salin
                    </button>
                  )}

                  {item.source === 'uploaded' && item.asset && canWrite ? (
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.asset!)}
                      className="cursor-pointer rounded-lg bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                      title="Hapus"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      {(item.isVideo || item.isPdf) && (
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-tki-ink px-2.5 py-1 text-[10.5px] font-semibold text-white dark:bg-white dark:text-tki-ink"
                        >
                          {item.isVideo ? <Play className="h-2.5 w-2.5 fill-current" /> : <Eye className="h-3 w-3" />}
                          {item.isVideo ? 'Putar' : 'Lihat'}
                        </button>
                      )}
                      {onNavigate && (
                        <button
                          type="button"
                          onClick={() => openItemSection(item)}
                          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright"
                        >
                          Buka <ArrowUpRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className={`overflow-x-auto rounded-2xl ${card}`}>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] text-slate-500 dark:border-white/[0.06] dark:bg-white/[0.02]">
                <th className="px-4 py-3 font-semibold">Nama File</th>
                <th className="px-4 py-3 font-semibold">Terhubung Ke</th>
                <th className="px-4 py-3 font-semibold">Jenis</th>
                <th className="px-4 py-3 font-semibold">Sumber</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {visibleItems.map((item) => (
                <tr key={item.id} className="transition hover:bg-tki-tint/60 dark:hover:bg-white/[0.03]">
                  <td className="px-4 py-2.5 font-semibold">
                    <span className="inline-flex items-center gap-3">
                      <div className="h-10 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200/80 dark:border-white/10">
                        <MediaThumb
                          src={item.thumbUrl}
                          alt={item.title}
                          className="h-full w-full"
                          fallbackIcon={
                            item.is3d ? <FileBox className="h-4 w-4 text-tki-bright" /> : <HardDrive className="h-4 w-4 opacity-50" />
                          }
                        />
                      </div>
                      <span className="max-w-[220px] truncate">{item.title}</span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                    {item.asset ? formatDateTime(item.asset.created_at) : item.subtitle}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{item.typeLabel}</td>
                  <td className="px-4 py-2.5">
                    <StatusPill
                      label={item.source === 'uploaded' ? 'Upload Server' : 'Website'}
                      tone={item.source === 'uploaded' ? 'green' : 'neutral'}
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      {item.source === 'uploaded' && item.asset ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleCopy(item.id, item.asset!.id, 'ID aset')}
                            className="cursor-pointer rounded-lg bg-slate-100 p-1.5 text-slate-700 dark:bg-white/[0.06] dark:text-slate-200"
                            title="Salin ID"
                          >
                            {copiedId === item.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                          {item.asset.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => void handleDownload(item.asset!)}
                              className="cursor-pointer rounded-lg bg-slate-100 p-1.5 text-slate-700 dark:bg-white/[0.06] dark:text-slate-200"
                              title="Unduh"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(item.asset!)}
                              className="cursor-pointer rounded-lg bg-rose-50 p-1.5 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                              title="Hapus"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          {(item.isVideo || item.isPdf) && (
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-tki-ink px-2.5 py-1.5 text-[11px] font-semibold text-white dark:bg-white dark:text-tki-ink"
                            >
                              {item.isVideo ? <Play className="h-3 w-3 fill-current" /> : <Eye className="h-3 w-3" />}
                              {item.isVideo ? 'Putar' : 'Lihat'}
                            </button>
                          )}
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => openItemSection(item)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-tki-tint px-2.5 py-1.5 text-[11px] font-semibold text-tki-accent hover:bg-tki-soft-hover dark:bg-tki-bright/15 dark:text-tki-bright"
                            >
                              Buka <ArrowUpRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasMore && nextCursor && sourceFilter !== 'website' && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void loadAssets(nextCursor)}
            className="cursor-pointer rounded-full bg-tki-ink px-6 py-2.5 text-xs font-semibold text-white hover:bg-tki-ink-hover dark:bg-white dark:text-tki-ink"
          >
            Muat lebih banyak file server
          </button>
        </div>
      )}

      {onNavigate && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate('guide')}
            className="cursor-pointer text-xs font-semibold text-tki-accent hover:underline dark:text-tki-bright"
          >
            Panduan format file &amp; solusi error ada di menu Panduan &amp; Bantuan →
          </button>
        </div>
      )}

      {/* Clean Upload Modal (replaces bulky always-visible 1-2-3 panel) */}
      <AdminModal
        open={uploadOpen}
        title="Upload File Baru"
        subtitle="Pilih kategori, tarik & lepas file, lalu validasi otomatis."
        onClose={() => {
          if (!uploading) setUploadOpen(false);
        }}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {KIND_CHOICES.map((opt) => {
              const Icon = opt.icon;
              const active = kind === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    if (file) setPrevFileState({ kind, file });
                    setKind(opt.value);
                    setFile(null);
                    setStage('idle');
                  }}
                  className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                    active
                      ? 'border-tki-ink bg-tki-ink text-white dark:border-white dark:bg-white dark:text-tki-ink'
                      : 'border-slate-200 bg-slate-50 hover:border-tki-accent-2 dark:border-white/10 dark:bg-tki-elev-2'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-tki-bright dark:text-tki-accent' : 'text-slate-500'}`} />
                  <p className="mt-1.5 text-xs font-semibold">{opt.title}</p>
                  <p className={`text-[10.5px] ${active ? 'opacity-75' : 'text-slate-500'}`}>{opt.desc}</p>
                </button>
              );
            })}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingDropzone(true);
            }}
            onDragLeave={() => setDraggingDropzone(false)}
            onDrop={onDropInModal}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
              draggingDropzone
                ? 'border-tki-accent bg-tki-tint dark:bg-tki-bright/10'
                : 'border-slate-300 bg-slate-50/70 hover:border-tki-accent-2 dark:border-white/20 dark:bg-tki-elev-2'
            }`}
          >
            <UploadCloud className="h-9 w-9 text-tki-accent dark:text-tki-bright" />
            <p className="text-sm font-semibold">
              {file ? file.name : `Tarik & lepas file ${activeChoice.title} di sini`}
            </p>
            <p className="text-xs text-slate-500">
              {file ? `${formatBytes(file.size)} · Siap diunggah` : `Klik untuk memilih file · Format: ${activeChoice.desc} · Maks. 250 MB`}
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept={ASSET_FORMAT_META[kind].acceptAttr}
              className="hidden"
              onChange={(e) => {
                handlePickedFile(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {file && !uploading && (
                <button
                  type="button"
                  onClick={() => {
                    setPrevFileState({ kind, file });
                    setFile(null);
                    setStage('idle');
                    showToast('Pilihan file dilepas. Klik Undo jika tidak sengaja.', 'info');
                  }}
                  className="cursor-pointer rounded-full bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-600 dark:bg-white/10 dark:text-slate-200"
                >
                  Lepas File
                </button>
              )}
              {prevFileState && !uploading && (
                <button
                  type="button"
                  onClick={() => {
                    setKind(prevFileState.kind);
                    setFile(prevFileState.file);
                    setPrevFileState(null);
                    setStage('idle');
                    showToast(`Pilihan file "${prevFileState.file.name}" dikembalikan.`, 'info');
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo ({prevFileState.file.name})
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={uploading || !file}
              onClick={() => void handleUpload()}
              className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-tki-ink px-6 text-xs font-bold text-white transition hover:bg-tki-ink-hover disabled:opacity-45 dark:bg-white dark:text-tki-ink"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : stage === 'done' ? (
                <Check className="h-4 w-4 text-emerald-400" />
              ) : (
                <UploadCloud className="h-4 w-4 text-tki-bright dark:text-tki-accent" />
              )}
              {uploading
                ? stage === 'presign'
                  ? 'Menyiapkan...'
                  : stage === 'put'
                    ? 'Mengirim file...'
                    : 'Memverifikasi...'
                : 'Upload & Verifikasi'}
            </button>
          </div>
        </div>
      </AdminModal>

      {/* In-place Media Preview Modal (Video Player / PDF Viewer / Full-size Image Lightbox) */}
      <AdminModal
        open={previewItem !== null}
        title={previewItem?.title ?? 'Pratinjau Media'}
        subtitle={previewItem?.subtitle}
        onClose={() => setPreviewItem(null)}
        maxWidth={previewItem?.isPdf ? 'max-w-5xl' : 'max-w-4xl'}
      >
        {previewItem && (
          <div className="space-y-4">
            {previewItem.isVideo && previewItem.mediaUrl ? (
              <video
                key={previewItem.mediaUrl}
                src={previewItem.mediaUrl}
                poster={previewItem.thumbUrl ?? undefined}
                controls
                autoPlay
                playsInline
                className="max-h-[68vh] w-full rounded-xl bg-black"
              />
            ) : previewItem.isPdf && previewItem.mediaUrl ? (
              <iframe
                src={previewItem.mediaUrl}
                title={`Pratinjau PDF ${previewItem.title}`}
                className="h-[68vh] w-full rounded-xl border border-slate-200 bg-white dark:border-white/10"
              />
            ) : (
              <div className="flex max-h-[68vh] items-center justify-center overflow-hidden rounded-xl bg-slate-100 p-2 dark:bg-tki-surface">
                <MediaThumb
                  src={previewItem.mediaUrl || previewItem.thumbUrl}
                  alt={previewItem.title}
                  className="max-h-[64vh] w-auto max-w-full rounded-lg object-contain"
                  fallbackIcon={renderTypeIcon(previewItem)}
                  fallbackText="Pratinjau tidak tersedia"
                />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="truncate font-mono text-[11px] text-slate-500">{previewItem.rawRef}</span>
              <div className="flex items-center gap-2">
                {previewItem.source === 'website' && onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewItem;
                      setPreviewItem(null);
                      openItemSection(target);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 font-semibold hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/10"
                  >
                    Buka di Menu <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
                {previewItem.mediaUrl && (
                  <a
                    href={previewItem.mediaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-tki-ink px-4 py-2 font-semibold text-white hover:bg-tki-ink-hover dark:bg-white dark:text-tki-ink"
                  >
                    Buka Tab Baru <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </AdminModal>
    </div>
  );
}
