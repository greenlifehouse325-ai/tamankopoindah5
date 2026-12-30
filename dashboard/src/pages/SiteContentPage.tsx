import {
  ArrowRightLeft,
  Camera,
  Compass,
  Edit3,
  Image as ImageIcon,
  Landmark,
  Layers,
  Map,
  MapPin,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AdminModal } from '../components/AdminModal';
import { MediaThumb, PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { resolveHeroThumb } from '../lib/media-ref';
import { AssetPickerModal } from '../components/AssetPickerModal';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, slugify } from '../lib/api';
import type {
  DestinationRecord,
  EstateGalleryRecord,
  HandoverChapterRecord,
  LandmarkRecord,
  MapPinRecord,
  PageHeroRecord,
  PageSectionRecord,
  RedirectRecord,
} from '../lib/types';

type TabKey =
  | 'destinations'
  | 'landmarks'
  | 'handover'
  | 'gallery'
  | 'heroes'
  | 'pins'
  | 'sections'
  | 'redirects';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'destinations', label: 'Destinasi' },
  { key: 'landmarks', label: 'Landmark' },
  { key: 'handover', label: 'Serah Terima' },
  { key: 'gallery', label: 'Galeri Kawasan' },
  { key: 'heroes', label: 'Hero Halaman' },
  { key: 'pins', label: 'Pin Peta' },
  { key: 'sections', label: 'Bagian Halaman' },
  { key: 'redirects', label: 'Pengalihan Alamat' },
];

type PickerTarget =
  | null
  | 'destination'
  | 'landmark'
  | 'handover'
  | 'gallery'
  | 'hero-desktop'
  | 'hero-portrait';

export function SiteContentPage() {
  const { showToast, showTrashUndoToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card, input, label } = useAdminTheme();
  const canWrite = hasPermission('content:write');
  const canReadMedia = hasPermission('media:read');

  const [tab, setTab] = useState<TabKey>(() => {
    try {
      const saved = window.sessionStorage.getItem('tki_site_content_tab') as TabKey | null;
      if (saved && TABS.some((t) => t.key === saved)) {
        window.sessionStorage.removeItem('tki_site_content_tab');
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'destinations';
  });
  const [search, setSearch] = useState('');
  const [picker, setPicker] = useState<PickerTarget>(null);

  const [destinations, setDestinations] = useState<DestinationRecord[]>([]);
  const [landmarks, setLandmarks] = useState<LandmarkRecord[]>([]);
  const [handovers, setHandovers] = useState<HandoverChapterRecord[]>([]);
  const [gallery, setGallery] = useState<EstateGalleryRecord[]>([]);
  const [heroes, setHeroes] = useState<PageHeroRecord[]>([]);
  const [pins, setPins] = useState<MapPinRecord[]>([]);
  const [sections, setSections] = useState<PageSectionRecord[]>([]);
  const [redirects, setRedirects] = useState<RedirectRecord[]>([]);

  // Destination modal state
  const [dModal, setDModal] = useState(false);
  const [dForm, setDForm] = useState<DestinationRecord>({
    id: '',
    facility_slug: 'sekitar-kawasan',
    label: '',
    address: '',
    query: '',
    place_id: null,
    image: '',
    image_asset_id: null,
    alt: '',
    position: null,
    is_wide: false,
    sort_order: 0,
  });

  // Landmark modal state
  const [lModal, setLModal] = useState(false);
  const [lId, setLId] = useState<string | null>(null);
  const [lFacilitySlug, setLFacilitySlug] = useState('');
  const [lNearbyJson, setLNearbyJson] = useState('[]');
  const [lExtra, setLExtra] = useState('');
  const [lExtraAssetId, setLExtraAssetId] = useState<string | null>(null);
  const [lCaption, setLCaption] = useState('');

  // Handover modal state
  const [hModal, setHModal] = useState(false);
  const [hForm, setHForm] = useState<HandoverChapterRecord>({
    id: '',
    slug: '',
    title: '',
    image_key: '',
    asset_id: null,
    video_slug: null,
    start_seconds: 0,
    sort_order: 0,
    is_published: true,
  });

  // Estate gallery modal state
  const [gModal, setGModal] = useState(false);
  const [gForm, setGForm] = useState<EstateGalleryRecord>({
    id: '',
    group_label: 'Kawasan',
    image_key: '',
    asset_id: null,
    caption: '',
    sort_order: 0,
    is_published: true,
  });

  // Page hero modal state
  const [hrModal, setHrModal] = useState(false);
  const [hrForm, setHrForm] = useState<PageHeroRecord>({
    page_key: '',
    image_key: '',
    asset_id: null,
    portrait_path: null,
    portrait_asset_id: null,
    alt_text: '',
  });

  // Map pin modal state
  const [pModal, setPModal] = useState(false);
  const [pForm, setPForm] = useState<MapPinRecord>({
    id: '',
    slug: '',
    name: '',
    pos_x: 50,
    pos_y: 50,
    info: '',
    target_url: null,
    target_label: null,
    is_3d_entry: false,
    sort_order: 0,
    is_published: true,
  });

  // Page section modal state
  const [sModal, setSModal] = useState(false);
  const [sKey, setSKey] = useState('');
  const [sItemsJson, setSItemsJson] = useState('[]');

  // Redirect modal state
  const [rModal, setRModal] = useState(false);
  const [rForm, setRForm] = useState<RedirectRecord>({
    source_path: '',
    destination_path: '',
    permanent: true,
  });

  const loadAll = useCallback(async () => {
    try {
      const [d, l, h, g, hr, p, s, r] = await Promise.all([
        apiFetch<DestinationRecord[]>('/api/v1/admin/destinations'),
        apiFetch<LandmarkRecord[]>('/api/v1/admin/landmarks'),
        apiFetch<HandoverChapterRecord[]>('/api/v1/admin/handover-chapters'),
        apiFetch<EstateGalleryRecord[]>('/api/v1/admin/estate-gallery'),
        apiFetch<PageHeroRecord[]>('/api/v1/admin/page-heroes'),
        apiFetch<MapPinRecord[]>('/api/v1/admin/map-pins'),
        apiFetch<PageSectionRecord[]>('/api/v1/admin/page-sections'),
        apiFetch<RedirectRecord[]>('/api/v1/admin/redirects'),
      ]);
      setDestinations(d);
      setLandmarks(l);
      setHandovers(h);
      setGallery(g);
      setHeroes(hr);
      setPins(p);
      setSections(s);
      setRedirects(r);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat konten halaman.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const q = search.trim().toLowerCase();
  const afterSave = async (msg: string, close: () => void) => {
    showToast(msg);
    close();
    await loadAll();
    void refreshStats();
  };

  const handleAdd = () => {
    if (tab === 'destinations') {
      setDForm({
        id: '',
        facility_slug: 'sekitar-kawasan',
        label: '',
        address: '',
        query: '',
        place_id: null,
        image: '',
        image_asset_id: null,
        alt: '',
        position: null,
        is_wide: false,
        sort_order: destinations.length,
      });
      setDModal(true);
    } else if (tab === 'landmarks') {
      setLId(null);
      setLFacilitySlug('');
      setLNearbyJson('[]');
      setLExtra('');
      setLExtraAssetId(null);
      setLCaption('');
      setLModal(true);
    } else if (tab === 'handover') {
      setHForm({
        id: '',
        slug: '',
        title: '',
        image_key: '',
        asset_id: null,
        video_slug: null,
        start_seconds: 0,
        sort_order: handovers.length,
        is_published: true,
      });
      setHModal(true);
    } else if (tab === 'gallery') {
      setGForm({
        id: '',
        group_label: 'Kawasan',
        image_key: '',
        asset_id: null,
        caption: '',
        sort_order: gallery.length,
        is_published: true,
      });
      setGModal(true);
    } else if (tab === 'heroes') {
      setHrForm({
        page_key: '',
        image_key: '',
        asset_id: null,
        portrait_path: null,
        portrait_asset_id: null,
        alt_text: '',
      });
      setHrModal(true);
    } else if (tab === 'pins') {
      setPForm({
        id: '',
        slug: '',
        name: '',
        pos_x: 50,
        pos_y: 50,
        info: '',
        target_url: null,
        target_label: null,
        is_3d_entry: false,
        sort_order: pins.length,
        is_published: true,
      });
      setPModal(true);
    } else if (tab === 'sections') {
      setSKey('');
      setSItemsJson('[]');
      setSModal(true);
    } else {
      setRForm({ source_path: '/', destination_path: '/', permanent: true });
      setRModal(true);
    }
  };

  const confirmDelete = async (title: string, _desc: string, req: () => Promise<void>) => {
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title,
      description: 'Yakin ingin menghapus data ini?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await req();
      showTrashUndoToast('Data konten');
      await loadAll();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus data.', 'error');
    }
  };

  const submitDestination = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/destinations', {
        method: 'POST',
        body: JSON.stringify({
          id: dForm.id || null,
          facility_slug: dForm.facility_slug.trim(),
          label: dForm.label.trim(),
          address: dForm.address.trim(),
          query: dForm.query.trim(),
          place_id: dForm.place_id?.trim() || null,
          image: dForm.image.trim(),
          image_asset_id: dForm.image_asset_id,
          alt: dForm.alt.trim(),
          position: dForm.position?.trim() || null,
          is_wide: dForm.is_wide,
          sort_order: Number(dForm.sort_order) || 0,
        }),
      });
      await afterSave('Destinasi tersimpan.', () => setDModal(false));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan destinasi.', 'error');
    }
  };

  const submitLandmark = async (e: FormEvent) => {
    e.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(lNearbyJson);
      if (!Array.isArray(parsed)) throw new Error('Daftar tempat sekitar harus berbentuk susunan daftar yang valid.');
    } catch (err) {
      showToast(err instanceof Error && !err.message.includes('JSON') ? err.message : 'Susunan daftar tempat sekitar belum sesuai. Periksa tanda koma atau tanda kurung.', 'error');
      return;
    }
    try {
      await apiFetch('/api/v1/admin/landmarks', {
        method: 'POST',
        body: JSON.stringify({
          id: lId,
          facility_slug: lFacilitySlug.trim(),
          nearby: parsed,
          extra: lExtra.trim(),
          extra_asset_id: lExtraAssetId,
          caption: lCaption.trim(),
        }),
      });
      await afterSave('Landmark tersimpan.', () => setLModal(false));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan landmark.', 'error');
    }
  };

  const submitHandover = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/handover-chapters', {
        method: 'POST',
        body: JSON.stringify({
          id: hForm.id || null,
          slug: hForm.slug.trim() || slugify(hForm.title),
          title: hForm.title.trim(),
          image_key: hForm.image_key.trim(),
          asset_id: hForm.asset_id,
          video_slug: hForm.video_slug?.trim() || null,
          start_seconds: Math.max(0, Number(hForm.start_seconds) || 0),
          sort_order: Number(hForm.sort_order) || 0,
          is_published: hForm.is_published,
        }),
      });
      await afterSave('Bab serah terima tersimpan.', () => setHModal(false));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan serah terima.', 'error');
    }
  };

  const submitGallery = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/estate-gallery', {
        method: 'POST',
        body: JSON.stringify({
          id: gForm.id || null,
          group_label: gForm.group_label.trim(),
          image_key: gForm.image_key.trim(),
          asset_id: gForm.asset_id,
          caption: gForm.caption.trim(),
          sort_order: Number(gForm.sort_order) || 0,
          is_published: gForm.is_published,
        }),
      });
      await afterSave('Foto galeri kawasan tersimpan.', () => setGModal(false));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan galeri kawasan.', 'error');
    }
  };

  const submitHero = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/page-heroes', {
        method: 'POST',
        body: JSON.stringify({
          page_key: hrForm.page_key.trim(),
          image_key: hrForm.image_key.trim(),
          asset_id: hrForm.asset_id,
          portrait_path: hrForm.portrait_path?.trim() || null,
          portrait_asset_id: hrForm.portrait_asset_id,
          alt_text: hrForm.alt_text.trim(),
        }),
      });
      await afterSave('Hero halaman tersimpan.', () => setHrModal(false));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan hero halaman.', 'error');
    }
  };

  const submitPin = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/map-pins', {
        method: 'POST',
        body: JSON.stringify({
          id: pForm.id || null,
          slug: pForm.slug.trim() || slugify(pForm.name),
          name: pForm.name.trim(),
          pos_x: Number(pForm.pos_x),
          pos_y: Number(pForm.pos_y),
          info: pForm.info.trim(),
          target_url: pForm.target_url?.trim() || null,
          target_label: pForm.target_label?.trim() || null,
          is_3d_entry: pForm.is_3d_entry,
          sort_order: Number(pForm.sort_order) || 0,
          is_published: pForm.is_published,
        }),
      });
      await afterSave('Pin peta tersimpan.', () => setPModal(false));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pin peta.', 'error');
    }
  };

  const submitSection = async (e: FormEvent) => {
    e.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(sItemsJson);
      if (parsed === null || typeof parsed !== 'object') {
        throw new Error('Isi bagian halaman harus berbentuk daftar atau pasangan data yang valid.');
      }
    } catch (err) {
      showToast(err instanceof Error && !err.message.includes('JSON') ? err.message : 'Susunan data bagian halaman belum sesuai. Periksa tanda koma atau tanda kurung.', 'error');
      return;
    }
    try {
      await apiFetch('/api/v1/admin/page-sections', {
        method: 'POST',
        body: JSON.stringify({ section_key: sKey.trim(), items: parsed }),
      });
      await afterSave('Bagian halaman tersimpan.', () => setSModal(false));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan bagian halaman.', 'error');
    }
  };

  const submitRedirect = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/redirects', {
        method: 'POST',
        body: JSON.stringify({
          source_path: rForm.source_path.trim(),
          destination_path: rForm.destination_path.trim(),
          permanent: rForm.permanent,
        }),
      });
      await afterSave('Redirect SEO tersimpan.', () => setRModal(false));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan redirect.', 'error');
    }
  };

  const countMap: Record<TabKey, number> = {
    destinations: destinations.length,
    landmarks: landmarks.length,
    handover: handovers.length,
    gallery: gallery.length,
    heroes: heroes.length,
    pins: pins.length,
    sections: sections.length,
    redirects: redirects.length,
  };

  const addLabels: Record<TabKey, string> = {
    destinations: 'Tambah Destinasi',
    landmarks: 'Tambah Landmark',
    handover: 'Tambah Bab',
    gallery: 'Tambah Foto',
    heroes: 'Tambah Hero',
    pins: 'Tambah Pin Peta',
    sections: 'Tambah Bagian',
    redirects: 'Tambah Redirect',
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Konten Halaman"
        description="Kelola destinasi sekitar, landmark, galeri udara kawasan, hero halaman, pin peta master plan, bagian khusus, dan pengalihan URL."
        countLabel={`${countMap[tab]} entri`}
        actionLabel={canWrite ? addLabels[tab] : undefined}
        onAction={canWrite ? handleAdd : undefined}
      />

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari judul atau alamat halaman..."
        tabs={TABS}
        activeTab={tab}
        onTabChange={(k) => setTab(k as TabKey)}
      />

      {tab === 'destinations' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {destinations
            .filter((d) => !q || d.label.toLowerCase().includes(q) || d.facility_slug.toLowerCase().includes(q))
            .map((d) => (
              <div key={d.id} className={`flex items-center justify-between gap-3 rounded-2xl p-3.5 ${card}`}>
                <div className="flex min-w-0 items-center gap-3">
                  <div className="h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10">
                    <MediaThumb
                      src={d.image}
                      alt={d.label}
                      className="h-full w-full"
                      fallbackIcon={<Compass className="h-4 w-4 opacity-60" />}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold">{d.label}</p>
                      {d.is_wide && <StatusPill label="Lebar" tone="amber" />}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-tki-muted dark:text-zinc-400">
                      {d.facility_slug} &middot; {d.address || d.query}
                    </p>
                  </div>
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDForm(d);
                        setDModal(true);
                      }}
                      className="cursor-pointer rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Ubah"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void confirmDelete(`Hapus "${d.label}"?`, 'Destinasi akan dihapus dari halaman fasilitas.', () =>
                          apiFetch(`/api/v1/admin/destinations/${d.id}`, { method: 'DELETE' }),
                        )
                      }
                      className="cursor-pointer rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                      title="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
        </div>
      )}

      {tab === 'landmarks' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {landmarks
            .filter((l) => !q || l.facility_slug.toLowerCase().includes(q) || l.caption.toLowerCase().includes(q))
            .map((l) => (
              <div key={l.id} className={`flex items-center justify-between gap-3 rounded-2xl p-3.5 ${card}`}>
                <div className="flex min-w-0 items-center gap-3">
                  <div className="h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10">
                    <MediaThumb
                      src={l.extra}
                      alt={l.caption || l.facility_slug}
                      className="h-full w-full"
                      fallbackIcon={<Landmark className="h-4 w-4 opacity-60" />}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{l.facility_slug}</p>
                    <p className="mt-0.5 truncate text-xs text-tki-muted dark:text-zinc-400">
                      {Array.isArray(l.nearby) ? l.nearby.length : 0} lokasi sekitar &middot; {l.caption}
                    </p>
                  </div>
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setLId(l.id);
                        setLFacilitySlug(l.facility_slug);
                        setLNearbyJson(JSON.stringify(l.nearby ?? [], null, 2));
                        setLExtra(l.extra);
                        setLExtraAssetId(l.extra_asset_id);
                        setLCaption(l.caption);
                        setLModal(true);
                      }}
                      className="cursor-pointer rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Ubah"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void confirmDelete(`Hapus landmark "${l.facility_slug}"?`, 'Entri landmark akan dihapus permanen.', () =>
                          apiFetch(`/api/v1/admin/landmarks/${l.id}`, { method: 'DELETE' }),
                        )
                      }
                      className="cursor-pointer rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                      title="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
        </div>
      )}

      {tab === 'handover' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {handovers
            .filter((h) => !q || h.title.toLowerCase().includes(q) || h.slug.toLowerCase().includes(q))
            .map((h) => (
              <div key={h.id} className={`flex items-center justify-between gap-3 rounded-2xl p-3.5 ${card}`}>
                <div className="flex min-w-0 items-center gap-3">
                  <div className="h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10">
                    <MediaThumb
                      src={h.image_key}
                      alt={h.title}
                      className="h-full w-full"
                      fallbackIcon={<Camera className="h-4 w-4 opacity-60" />}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold">{h.title}</p>
                      <StatusPill label={h.is_published ? 'Tayang' : 'Draf'} tone={h.is_published ? 'green' : 'neutral'} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-tki-muted dark:text-zinc-400">
                      {h.slug} &middot; {h.video_slug ? `Video ${h.video_slug} (${h.start_seconds}d)` : 'Tanpa tautan video'}
                    </p>
                  </div>
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setHForm(h);
                        setHModal(true);
                      }}
                      className="cursor-pointer rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Ubah"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void confirmDelete(`Hapus "${h.title}"?`, 'Bab serah terima akan dihapus.', () =>
                          apiFetch(`/api/v1/admin/handover-chapters/${h.id}`, { method: 'DELETE' }),
                        )
                      }
                      className="cursor-pointer rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                      title="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
        </div>
      )}

      {tab === 'gallery' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {gallery
            .filter(
              (g) =>
                !q ||
                g.caption.toLowerCase().includes(q) ||
                g.group_label.toLowerCase().includes(q) ||
                g.image_key.toLowerCase().includes(q),
            )
            .map((g) => (
              <div key={g.id} className={`overflow-hidden rounded-2xl ${card}`}>
                <div className="relative h-36 w-full overflow-hidden border-b border-slate-100 dark:border-white/[0.06]">
                  <MediaThumb
                    src={g.image_key}
                    alt={g.caption || g.image_key}
                    className="h-full w-full"
                    fallbackIcon={<ImageIcon className="h-5 w-5 opacity-55" />}
                  />
                  <div className="absolute top-2.5 right-2.5">
                    <StatusPill label={g.is_published ? 'Tayang' : 'Draf'} tone={g.is_published ? 'green' : 'neutral'} />
                  </div>
                </div>
                <div className="flex items-start justify-between gap-2 p-3.5">
                  <div className="min-w-0">
                    <span className="truncate text-[11px] font-semibold text-tki-accent dark:text-tki-bright">{g.group_label}</span>
                    <p className="mt-0.5 truncate text-xs font-medium">{g.caption || g.image_key}</p>
                  </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setGForm(g);
                        setGModal(true);
                      }}
                      className="cursor-pointer rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Ubah"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void confirmDelete(`Hapus foto "${g.image_key}"?`, 'Foto akan dihapus dari galeri kawasan.', () =>
                          apiFetch(`/api/v1/admin/estate-gallery/${g.id}`, { method: 'DELETE' }),
                        )
                      }
                      className="cursor-pointer rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                      title="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
                </div>
              </div>
            ))}
        </div>
      )}

      {tab === 'heroes' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {heroes
            .filter((hr) => !q || hr.page_key.toLowerCase().includes(q) || hr.alt_text.toLowerCase().includes(q))
            .map((hr) => (
              <div key={hr.page_key} className={`overflow-hidden rounded-2xl ${card}`}>
                <div className="relative h-32 w-full overflow-hidden border-b border-slate-100 dark:border-white/[0.06]">
                  <MediaThumb
                    src={resolveHeroThumb(hr.image_key || hr.page_key)}
                    alt={hr.alt_text || hr.page_key}
                    className="h-full w-full"
                    width={960}
                    fallbackIcon={<Map className="h-5 w-5 opacity-55" />}
                  />
                </div>
                <div className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{hr.page_key}</p>
                    <p className="mt-0.5 truncate text-xs text-tki-muted dark:text-zinc-400">
                      Desktop: {hr.image_key}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-tki-muted/80">
                      Mobile: {hr.portrait_path || 'Belum diatur'}
                    </p>
                  </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setHrForm(hr);
                        setHrModal(true);
                      }}
                      className="cursor-pointer rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Ubah"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void confirmDelete(`Hapus hero "${hr.page_key}"?`, 'Halaman akan kembali ke gambar cadangan.', () =>
                          apiFetch(`/api/v1/admin/page-heroes/${encodeURIComponent(hr.page_key)}`, { method: 'DELETE' }),
                        )
                      }
                      className="cursor-pointer rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                      title="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
                </div>
              </div>
            ))}
        </div>
      )}

      {tab === 'pins' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {pins
            .filter((p) => !q || p.name.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q))
            .map((p) => (
              <div key={p.id} className={`flex items-start justify-between gap-3 rounded-2xl p-4 ${card}`}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-tki-accent dark:text-tki-bright" />
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    {p.is_3d_entry && <StatusPill label="3D" tone="amber" />}
                    <StatusPill label={p.is_published ? 'Tayang' : 'Draf'} tone={p.is_published ? 'green' : 'neutral'} />
                  </div>
                  <p className="mt-1 text-xs text-tki-muted dark:text-zinc-400">
                    X: {p.pos_x}% &middot; Y: {p.pos_y}% &middot; {p.target_url || 'Tanpa tautan'}
                  </p>
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPForm(p);
                        setPModal(true);
                      }}
                      className="cursor-pointer rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Ubah"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void confirmDelete(`Hapus pin "${p.name}"?`, 'Pin akan dihapus dari peta master plan.', () =>
                          apiFetch(`/api/v1/admin/map-pins/${p.id}`, { method: 'DELETE' }),
                        )
                      }
                      className="cursor-pointer rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                      title="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
        </div>
      )}

      {tab === 'sections' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {sections
            .filter((s) => !q || s.section_key.toLowerCase().includes(q))
            .map((s) => (
              <div key={s.section_key} className={`flex items-start justify-between gap-3 rounded-2xl p-4 ${card}`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 shrink-0 text-[#3f6b4b]" />
                    <p className="truncate text-sm font-semibold">{s.section_key}</p>
                  </div>
                  <p className="mt-1 text-xs text-tki-muted dark:text-zinc-400">
                    {Array.isArray(s.items) ? `${s.items.length} item array` : 'Objek JSON'}
                  </p>
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSKey(s.section_key);
                        setSItemsJson(JSON.stringify(s.items, null, 2));
                        setSModal(true);
                      }}
                      className="cursor-pointer rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Ubah"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void confirmDelete(`Hapus bagian "${s.section_key}"?`, 'Bagian halaman akan kembali ke konten bawaan.', () =>
                          apiFetch(`/api/v1/admin/page-sections/${encodeURIComponent(s.section_key)}`, { method: 'DELETE' }),
                        )
                      }
                      className="cursor-pointer rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                      title="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
        </div>
      )}

      {tab === 'redirects' && (
        <div className="space-y-2.5">
          {redirects
            .filter(
              (r) =>
                !q ||
                r.source_path.toLowerCase().includes(q) ||
                r.destination_path.toLowerCase().includes(q),
            )
            .map((r) => (
              <div key={r.source_path} className={`flex items-center justify-between gap-3 rounded-2xl p-4 ${card}`}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ArrowRightLeft className="h-4 w-4 shrink-0 text-tki-accent dark:text-tki-bright" />
                    <code className="text-xs font-semibold">{r.source_path}</code>
                    <span className="text-xs text-tki-muted">ke</span>
                    <code className="text-xs text-tki-accent dark:text-tki-bright">{r.destination_path}</code>
                    <StatusPill label={r.permanent ? '301 Permanen' : '302 Sementara'} tone={r.permanent ? 'green' : 'amber'} />
                  </div>
                </div>
                {canWrite && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRForm(r);
                        setRModal(true);
                      }}
                      className="cursor-pointer rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/10"
                      title="Ubah"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void confirmDelete(
                          `Hapus redirect "${r.source_path}"?`,
                          'Tautan lama tidak lagi dialihkan secara otomatis.',
                          () =>
                            apiFetch(
                              `/api/v1/admin/redirects?source_path=${encodeURIComponent(r.source_path)}`,
                              { method: 'DELETE' },
                            ),
                        )
                      }
                      className="cursor-pointer rounded-lg p-2 text-rose-600 hover:bg-rose-500/10"
                      title="Hapus"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
        </div>
      )}

      {/* Modals */}
      <AdminModal open={dModal} title={dForm.id ? 'Ubah Destinasi' : 'Tambah Destinasi'} onClose={() => setDModal(false)}>
        <form onSubmit={submitDestination} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>Kode Kategori Fasilitas</label>
              <input className={input} value={dForm.facility_slug} onChange={(e) => setDForm({ ...dForm, facility_slug: e.target.value })} required />
            </div>
            <div>
              <label className={label}>Label</label>
              <input className={input} value={dForm.label} onChange={(e) => setDForm({ ...dForm, label: e.target.value })} required />
            </div>
          </div>
          <div>
            <label className={label}>Alamat</label>
            <input className={input} value={dForm.address} onChange={(e) => setDForm({ ...dForm, address: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>Query Peta</label>
              <input className={input} value={dForm.query} onChange={(e) => setDForm({ ...dForm, query: e.target.value })} />
            </div>
            <div>
              <label className={label}>Place ID (opsional)</label>
              <input className={input} value={dForm.place_id ?? ''} onChange={(e) => setDForm({ ...dForm, place_id: e.target.value })} />
            </div>
          </div>
          <div>
            <label className={label}>Gambar / Kunci Foto</label>
            <div className="flex gap-2">
              <input className={input} value={dForm.image} onChange={(e) => setDForm({ ...dForm, image: e.target.value })} required />
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('destination')} className="mt-1.5 shrink-0 cursor-pointer rounded-lg border border-black/15 px-3 text-xs font-semibold dark:border-white/15">
                  Pilih
                </button>
              )}
            </div>
          </div>
          <div>
            <label className={label}>Teks Alt</label>
            <input className={input} value={dForm.alt} onChange={(e) => setDForm({ ...dForm, alt: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className={label}>Posisi Fokus</label>
              <input className={input} placeholder="center 35%" value={dForm.position ?? ''} onChange={(e) => setDForm({ ...dForm, position: e.target.value })} />
            </div>
            <div>
              <label className={label}>Urutan</label>
              <input className={input} type="number" value={dForm.sort_order} onChange={(e) => setDForm({ ...dForm, sort_order: Number(e.target.value) })} />
            </div>
            <label className="mt-6 flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={dForm.is_wide} onChange={(e) => setDForm({ ...dForm, is_wide: e.target.checked })} />
              Kartu Lebar
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDModal(false)} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AdminModal open={lModal} title={lId ? 'Ubah Landmark' : 'Tambah Landmark'} onClose={() => setLModal(false)}>
        <form onSubmit={submitLandmark} className="space-y-3">
          <div>
            <label className={label}>Kode Kategori Fasilitas</label>
            <input className={input} value={lFacilitySlug} onChange={(e) => setLFacilitySlug(e.target.value)} required />
          </div>
          <div>
            <label className={label}>Gambar Tambahan</label>
            <div className="flex gap-2">
              <input className={input} value={lExtra} onChange={(e) => setLExtra(e.target.value)} />
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('landmark')} className="mt-1.5 shrink-0 cursor-pointer rounded-lg border border-black/15 px-3 text-xs font-semibold dark:border-white/15">
                  Pilih
                </button>
              )}
            </div>
          </div>
          <div>
            <label className={label}>Caption</label>
            <input className={input} value={lCaption} onChange={(e) => setLCaption(e.target.value)} />
          </div>
          <div>
            <label className={label}>Daftar Tempat Sekitar (format daftar teknis)</label>
            <textarea className={`${input} min-h-[140px] font-mono text-xs`} value={lNearbyJson} onChange={(e) => setLNearbyJson(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLModal(false)} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AdminModal open={hModal} title={hForm.id ? 'Ubah Bab Serah Terima' : 'Tambah Bab Serah Terima'} onClose={() => setHModal(false)}>
        <form onSubmit={submitHandover} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>Judul</label>
              <input className={input} value={hForm.title} onChange={(e) => setHForm({ ...hForm, title: e.target.value })} required />
            </div>
            <div>
              <label className={label}>Nama Tautan (otomatis jika kosong)</label>
              <input className={input} value={hForm.slug} onChange={(e) => setHForm({ ...hForm, slug: e.target.value })} placeholder="otomatis jika kosong" />
            </div>
          </div>
          <div>
            <label className={label}>Gambar / Kunci Foto</label>
            <div className="flex gap-2">
              <input className={input} value={hForm.image_key} onChange={(e) => setHForm({ ...hForm, image_key: e.target.value })} required />
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('handover')} className="mt-1.5 shrink-0 cursor-pointer rounded-lg border border-black/15 px-3 text-xs font-semibold dark:border-white/15">
                  Pilih
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={label}>Nama Tautan Video</label>
              <input className={input} value={hForm.video_slug ?? ''} onChange={(e) => setHForm({ ...hForm, video_slug: e.target.value })} />
            </div>
            <div>
              <label className={label}>Mulai (detik)</label>
              <input className={input} type="number" min={0} value={hForm.start_seconds} onChange={(e) => setHForm({ ...hForm, start_seconds: Number(e.target.value) })} />
            </div>
            <div>
              <label className={label}>Urutan</label>
              <input className={input} type="number" value={hForm.sort_order} onChange={(e) => setHForm({ ...hForm, sort_order: Number(e.target.value) })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={hForm.is_published} onChange={(e) => setHForm({ ...hForm, is_published: e.target.checked })} />
            Tayangkan di website
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setHModal(false)} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AdminModal open={gModal} title={gForm.id ? 'Ubah Foto Galeri' : 'Tambah Foto Galeri'} onClose={() => setGModal(false)}>
        <form onSubmit={submitGallery} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>Kelompok</label>
              <input className={input} value={gForm.group_label} onChange={(e) => setGForm({ ...gForm, group_label: e.target.value })} required />
            </div>
            <div>
              <label className={label}>Urutan</label>
              <input className={input} type="number" value={gForm.sort_order} onChange={(e) => setGForm({ ...gForm, sort_order: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <label className={label}>Kunci / URL Foto</label>
            <div className="flex gap-2">
              <input className={input} value={gForm.image_key} onChange={(e) => setGForm({ ...gForm, image_key: e.target.value })} required />
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('gallery')} className="mt-1.5 shrink-0 cursor-pointer rounded-lg border border-black/15 px-3 text-xs font-semibold dark:border-white/15">
                  Pilih
                </button>
              )}
            </div>
          </div>
          <div>
            <label className={label}>Caption</label>
            <input className={input} value={gForm.caption} onChange={(e) => setGForm({ ...gForm, caption: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={gForm.is_published} onChange={(e) => setGForm({ ...gForm, is_published: e.target.checked })} />
            Tayangkan di galeri
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGModal(false)} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AdminModal open={hrModal} title="Atur Hero Halaman" onClose={() => setHrModal(false)}>
        <form onSubmit={submitHero} className="space-y-3">
          <div>
            <label className={label}>Kunci Halaman (misal: home, hunian, komersial)</label>
            <input className={input} value={hrForm.page_key} onChange={(e) => setHrForm({ ...hrForm, page_key: e.target.value })} required />
          </div>
          <div>
            <label className={label}>Foto Desktop</label>
            <div className="flex gap-2">
              <input className={input} value={hrForm.image_key} onChange={(e) => setHrForm({ ...hrForm, image_key: e.target.value })} required />
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('hero-desktop')} className="mt-1.5 shrink-0 cursor-pointer rounded-lg border border-black/15 px-3 text-xs font-semibold dark:border-white/15">
                  Pilih
                </button>
              )}
            </div>
          </div>
          <div>
            <label className={label}>Foto Portrait Mobile (opsional)</label>
            <div className="flex gap-2">
              <input className={input} value={hrForm.portrait_path ?? ''} onChange={(e) => setHrForm({ ...hrForm, portrait_path: e.target.value })} />
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('hero-portrait')} className="mt-1.5 shrink-0 cursor-pointer rounded-lg border border-black/15 px-3 text-xs font-semibold dark:border-white/15">
                  Pilih
                </button>
              )}
            </div>
          </div>
          <div>
            <label className={label}>Teks Alt</label>
            <input className={input} value={hrForm.alt_text} onChange={(e) => setHrForm({ ...hrForm, alt_text: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setHrModal(false)} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AdminModal open={pModal} title={pForm.id ? 'Ubah Pin Peta' : 'Tambah Pin Peta'} onClose={() => setPModal(false)}>
        <form onSubmit={submitPin} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>Nama Lokasi</label>
              <input className={input} value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} required />
            </div>
            <div>
              <label className={label}>Nama Tautan (otomatis jika kosong)</label>
              <input className={input} value={pForm.slug} onChange={(e) => setPForm({ ...pForm, slug: e.target.value })} placeholder="otomatis jika kosong" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={label}>Posisi X (0-100)</label>
              <input className={input} type="number" step="0.1" min={0} max={100} value={pForm.pos_x} onChange={(e) => setPForm({ ...pForm, pos_x: Number(e.target.value) })} required />
            </div>
            <div>
              <label className={label}>Posisi Y (0-100)</label>
              <input className={input} type="number" step="0.1" min={0} max={100} value={pForm.pos_y} onChange={(e) => setPForm({ ...pForm, pos_y: Number(e.target.value) })} required />
            </div>
            <div>
              <label className={label}>Urutan</label>
              <input className={input} type="number" value={pForm.sort_order} onChange={(e) => setPForm({ ...pForm, sort_order: Number(e.target.value) })} />
            </div>
          </div>
          <div>
            <label className={label}>Keterangan</label>
            <textarea className={input} rows={2} value={pForm.info} onChange={(e) => setPForm({ ...pForm, info: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={label}>URL Tujuan</label>
              <input className={input} value={pForm.target_url ?? ''} onChange={(e) => setPForm({ ...pForm, target_url: e.target.value })} />
            </div>
            <div>
              <label className={label}>Label Tombol</label>
              <input className={input} value={pForm.target_label ?? ''} onChange={(e) => setPForm({ ...pForm, target_label: e.target.value })} />
            </div>
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={pForm.is_3d_entry} onChange={(e) => setPForm({ ...pForm, is_3d_entry: e.target.checked })} />
              Pintu Tur 3D
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={pForm.is_published} onChange={(e) => setPForm({ ...pForm, is_published: e.target.checked })} />
              Tayangkan di peta
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPModal(false)} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AdminModal open={sModal} title="Atur Bagian Halaman" onClose={() => setSModal(false)}>
        <form onSubmit={submitSection} className="space-y-3">
          <div>
            <label className={label}>Kunci Bagian (misal: park_walk)</label>
            <input className={input} value={sKey} onChange={(e) => setSKey(e.target.value)} required />
          </div>
          <div>
            <label className={label}>Isi Data (format teknis)</label>
            <textarea className={`${input} min-h-[200px] font-mono text-xs`} value={sItemsJson} onChange={(e) => setSItemsJson(e.target.value)} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSModal(false)} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AdminModal open={rModal} title="Atur Redirect SEO" onClose={() => setRModal(false)}>
        <form onSubmit={submitRedirect} className="space-y-3">
          <div>
            <label className={label}>Path Lama (diawali /)</label>
            <input className={input} placeholder="/cluster/lama/" value={rForm.source_path} onChange={(e) => setRForm({ ...rForm, source_path: e.target.value })} required />
          </div>
          <div>
            <label className={label}>Path atau URL Baru</label>
            <input className={input} placeholder="/cluster/baru/" value={rForm.destination_path} onChange={(e) => setRForm({ ...rForm, destination_path: e.target.value })} required />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={rForm.permanent} onChange={(e) => setRForm({ ...rForm, permanent: e.target.checked })} />
            Redirect permanen (301)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRModal(false)} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 text-xs font-semibold dark:border-white/15">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AssetPickerModal
        open={picker !== null}
        allowedKinds={['image', 'hero', 'floorplan']}
        onClose={() => setPicker(null)}
        onSelect={(asset, url) => {
          if (picker === 'destination') {
            setDForm((f) => ({ ...f, image: url, image_asset_id: asset.id }));
          } else if (picker === 'landmark') {
            setLExtra(url);
            setLExtraAssetId(asset.id);
          } else if (picker === 'handover') {
            setHForm((f) => ({ ...f, image_key: url, asset_id: asset.id }));
          } else if (picker === 'gallery') {
            setGForm((f) => ({ ...f, image_key: url, asset_id: asset.id }));
          } else if (picker === 'hero-desktop') {
            setHrForm((f) => ({ ...f, image_key: url, asset_id: asset.id }));
          } else if (picker === 'hero-portrait') {
            setHrForm((f) => ({ ...f, portrait_path: url, portrait_asset_id: asset.id }));
          }
        }}
      />
    </div>
  );
}
