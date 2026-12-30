import { Building2, ChevronDown, ChevronUp, Edit3, Home, Images, Plus, Store, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminModal } from '../components/AdminModal';
import { MediaThumb, PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { AssetPickerModal } from '../components/AssetPickerModal';
import { DraftStatusBar, SavedDraftCard } from '../components/DraftBanner';
import { GuidedFlowModal, NumberStepper } from '../components/GuidedFlowModal';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, parseLocaleDecimal, slugify } from '../lib/api';
import { clearDraft, loadDraft, useAutoSaveDraft } from '../lib/use-draft';
import type { ClusterDetail, UnitRecord } from '../lib/types';

interface ClusterDraft {
  step: number;
  name: string;
  slug: string;
  cat: 'residential' | 'commercial';
  tagline: string;
  desc: string;
  hero: string;
  heroAssetId: string | null;
  siteplan: string;
  siteplanAssetId: string | null;
  video: string;
  videoAssetId: string | null;
  source: string;
  label: string;
  avail: string;
  features: string[];
  published: boolean;
  featured: boolean;
  sortOrder: number;
}

interface UnitDraft {
  step: number;
  name: string;
  slug: string;
  building: string;
  land: string;
  buildingLabel: string;
  landLabel: string;
  beds: number;
  baths: number;
  bedsLabel: string;
  bathsLabel: string;
  cars: number;
  floors: number;
  note: string;
  priceLabel: string;
  image: string;
  imageAssetId: string | null;
  floorplan: string;
  floorplanAssetId: string | null;
  sold: boolean;
  sortOrder: number;
}

const SUGGESTED_FEATURES = [
  'Keamanan 24 jam',
  'Akses satu gerbang',
  'Taman bermain',
  'Lapangan basket',
  'Jogging track',
  'Dekat pintu tol',
  'Area parkir luas',
];

const AVAILABILITY_PRESETS = [
  'Tersedia',
  'Unit terbatas',
  'Konsultasikan ketersediaan',
];

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function ClustersPage() {
  const { showToast, showTrashUndoToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card, input, label, isDark } = useAdminTheme();
  const canWrite = hasPermission('content:write');
  const canReadMedia = hasPermission('media:read');

  const [clusters, setClusters] = useState<ClusterDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Cluster Guided Flow State
  const [clusterModal, setClusterModal] = useState(false);
  const [clusterStep, setClusterStep] = useState(0);
  const [editingCluster, setEditingCluster] = useState<ClusterDetail | null>(null);
  const [cName, setCName] = useState('');
  const [cSlug, setCSlug] = useState('');
  const [showCSlug, setShowCSlug] = useState(false);
  const [cCat, setCCat] = useState<'residential' | 'commercial'>('residential');
  const [cTagline, setCTagline] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cHero, setCHero] = useState('');
  const [cHeroAssetId, setCHeroAssetId] = useState<string | null>(null);
  const [cSiteplan, setCSiteplan] = useState('');
  const [cSiteplanAssetId, setCSiteplanAssetId] = useState<string | null>(null);
  const [cVideo, setCVideo] = useState('');
  const [cVideoAssetId, setCVideoAssetId] = useState<string | null>(null);
  const [cSource, setCSource] = useState('');
  const [cLabel, setCLabel] = useState('');
  const [cAvail, setCAvail] = useState('');
  const [cFeatures, setCFeatures] = useState<string[]>([]);
  const [newFeature, setNewFeature] = useState('');
  const [cPublished, setCPublished] = useState(true);
  const [cFeatured, setCFeatured] = useState(true);
  const [cSortOrder, setCSortOrder] = useState(0);
  const [saving, setSaving] = useState(false);

  // Unit Guided Flow State
  const [unitModal, setUnitModal] = useState<{ clusterId: string; unit: UnitRecord | null } | null>(null);
  const [unitStep, setUnitStep] = useState(0);
  const [uName, setUName] = useState('');
  const [uSlug, setUSlug] = useState('');
  const [showUSlug, setShowUSlug] = useState(false);
  const [uBuilding, setUBuilding] = useState('46');
  const [uLand, setULand] = useState('78');
  const [uBuildingLabel, setUBuildingLabel] = useState('');
  const [uLandLabel, setULandLabel] = useState('');
  const [uBeds, setUBeds] = useState(2);
  const [uBaths, setUBaths] = useState(1);
  const [uBedsLabel, setUBedsLabel] = useState('');
  const [uBathsLabel, setUBathsLabel] = useState('');
  const [uCars, setUCars] = useState(1);
  const [uFloors, setUFloors] = useState(1);
  const [uNote, setUNote] = useState('');
  const [uPriceLabel, setUPriceLabel] = useState('');
  const [uImage, setUImage] = useState('');
  const [uImageAssetId, setUImageAssetId] = useState<string | null>(null);
  const [uFloorplan, setUFloorplan] = useState('');
  const [uFloorplanAssetId, setUFloorplanAssetId] = useState<string | null>(null);
  const [uSold, setUSold] = useState(false);
  const [uSortOrder, setUSortOrder] = useState(0);

  // Gallery Modal State
  const [galleryCluster, setGalleryCluster] = useState<ClusterDetail | null>(null);
  const [gKey, setGKey] = useState('');
  const [gCaption, setGCaption] = useState('');
  const [gAssetId, setGAssetId] = useState<string | null>(null);
  const [gSaving, setGSaving] = useState(false);

  // Asset Picker Context
  const [pickerTarget, setPickerTarget] = useState<null | 'cHero' | 'cSiteplan' | 'uImage' | 'uFloorplan' | 'gallery'>(null);

  // Draft states (Cluster + Unit)
  const [cDraftSavedAt, setCDraftSavedAt] = useState<string | null>(null);
  const [cPendingDraft, setCPendingDraft] = useState<{ savedAt: string; data: ClusterDraft } | null>(null);
  const [cNewDraftMeta, setCNewDraftMeta] = useState<string | null>(() => loadDraft<ClusterDraft>('cluster:new')?.savedAt ?? null);
  const [uDraftSavedAt, setUDraftSavedAt] = useState<string | null>(null);
  const [uPendingDraft, setUPendingDraft] = useState<{ savedAt: string; data: UnitDraft } | null>(null);

  const cDraftScope = editingCluster ? `cluster:${editingCluster.id}` : 'cluster:new';
  const cCurrentDraft = useMemo<ClusterDraft>(
    () => ({
      step: clusterStep, name: cName, slug: cSlug, cat: cCat, tagline: cTagline, desc: cDesc,
      hero: cHero, heroAssetId: cHeroAssetId, siteplan: cSiteplan, siteplanAssetId: cSiteplanAssetId,
      video: cVideo, videoAssetId: cVideoAssetId, source: cSource, label: cLabel, avail: cAvail,
      features: cFeatures, published: cPublished, featured: cFeatured, sortOrder: cSortOrder,
    }),
    [clusterStep, cName, cSlug, cCat, cTagline, cDesc, cHero, cHeroAssetId, cSiteplan, cSiteplanAssetId, cVideo, cVideoAssetId, cSource, cLabel, cAvail, cFeatures, cPublished, cFeatured, cSortOrder],
  );
  useAutoSaveDraft({
    enabled: clusterModal && cPendingDraft === null,
    scope: cDraftScope,
    data: cCurrentDraft,
    hasContent: Boolean(cName.trim() || cTagline.trim() || cDesc.trim() || cFeatures.length > 0),
    onSaved: (iso) => {
      setCDraftSavedAt(iso);
      if (!editingCluster) setCNewDraftMeta(iso);
    },
  });

  const uDraftScope = unitModal ? `unit:${unitModal.clusterId}:${unitModal.unit?.id ?? 'new'}` : 'unit:none';
  const uCurrentDraft = useMemo<UnitDraft>(
    () => ({
      step: unitStep, name: uName, slug: uSlug, building: uBuilding, land: uLand,
      buildingLabel: uBuildingLabel, landLabel: uLandLabel, beds: uBeds, baths: uBaths,
      bedsLabel: uBedsLabel, bathsLabel: uBathsLabel, cars: uCars, floors: uFloors,
      note: uNote, priceLabel: uPriceLabel, image: uImage, imageAssetId: uImageAssetId,
      floorplan: uFloorplan, floorplanAssetId: uFloorplanAssetId, sold: uSold, sortOrder: uSortOrder,
    }),
    [unitStep, uName, uSlug, uBuilding, uLand, uBuildingLabel, uLandLabel, uBeds, uBaths, uBedsLabel, uBathsLabel, uCars, uFloors, uNote, uPriceLabel, uImage, uImageAssetId, uFloorplan, uFloorplanAssetId, uSold, uSortOrder],
  );
  useAutoSaveDraft({
    enabled: unitModal !== null && uPendingDraft === null,
    scope: uDraftScope,
    data: uCurrentDraft,
    hasContent: Boolean(uName.trim() || uNote.trim() || uPriceLabel.trim()),
    onSaved: setUDraftSavedAt,
  });

  const applyClusterDraft = (d: ClusterDraft) => {
    setClusterStep(d.step ?? 0); setCName(d.name ?? ''); setCSlug(d.slug ?? '');
    setCCat(d.cat ?? 'residential'); setCTagline(d.tagline ?? ''); setCDesc(d.desc ?? '');
    setCHero(d.hero || 'edelweiss'); setCHeroAssetId(d.heroAssetId ?? null);
    setCSiteplan(d.siteplan ?? ''); setCSiteplanAssetId(d.siteplanAssetId ?? null);
    setCVideo(d.video ?? ''); setCVideoAssetId(d.videoAssetId ?? null);
    setCSource(d.source ?? ''); setCLabel(d.label ?? ''); setCAvail(d.avail ?? 'Konsultasikan ketersediaan');
    setCFeatures(Array.isArray(d.features) ? d.features : []);
    setCPublished(d.published ?? true); setCFeatured(d.featured ?? true);
    setCSortOrder(d.sortOrder ?? 0);
  };

  const applyUnitDraft = (d: UnitDraft) => {
    setUnitStep(d.step ?? 0); setUName(d.name ?? ''); setUSlug(d.slug ?? '');
    setUBuilding(d.building ?? '46'); setULand(d.land ?? '78');
    setUBuildingLabel(d.buildingLabel ?? ''); setULandLabel(d.landLabel ?? '');
    setUBeds(d.beds ?? 2); setUBaths(d.baths ?? 1);
    setUBedsLabel(d.bedsLabel ?? ''); setUBathsLabel(d.bathsLabel ?? '');
    setUCars(d.cars ?? 1); setUFloors(d.floors ?? 1);
    setUNote(d.note ?? ''); setUPriceLabel(d.priceLabel ?? '');
    setUImage(d.image || 'elara'); setUImageAssetId(d.imageAssetId ?? null);
    setUFloorplan(d.floorplan ?? ''); setUFloorplanAssetId(d.floorplanAssetId ?? null);
    setUSold(Boolean(d.sold)); setUSortOrder(d.sortOrder ?? 0);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<ClusterDetail[]>('/api/v1/admin/clusters');
      setClusters(data);
      setGalleryCluster((prev) => (prev ? data.find((c) => c.id === prev.id) ?? null : null));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat klaster.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clusters.filter((c) => {
      if (tab !== 'all' && c.category !== tab) return false;
      return !q || c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q);
    });
  }, [clusters, search, tab]);

  const openClusterModal = (c: ClusterDetail | null, autoRestore = false) => {
    setEditingCluster(c);
    setClusterStep(0);
    setShowCSlug(false);
    setCName(c?.name ?? '');
    setCSlug(c?.slug ?? '');
    setCCat(c?.category ?? 'residential');
    setCTagline(c?.tagline ?? '');
    setCDesc(c?.description ?? '');
    setCHero(c?.hero ?? 'edelweiss');
    setCHeroAssetId(c?.hero_asset_id ?? null);
    setCSiteplan(c?.siteplan ?? '');
    setCSiteplanAssetId(c?.siteplan_asset_id ?? null);
    setCVideo(c?.video ?? '');
    setCVideoAssetId(c?.video_asset_id ?? null);
    setCSource(c?.source ?? '');
    setCLabel(c?.label ?? '');
    setCAvail(c?.availability ?? 'Konsultasikan ketersediaan');
    setCFeatures(c?.features ?? []);
    setNewFeature('');
    setCPublished(c?.is_published ?? true);
    setCFeatured(c?.is_featured ?? true);
    setCSortOrder(c?.sort_order ?? clusters.length);
    const saved = loadDraft<ClusterDraft>(c ? `cluster:${c.id}` : 'cluster:new');
    if (saved && autoRestore) {
      applyClusterDraft(saved.data); setCPendingDraft(null); setCDraftSavedAt(saved.savedAt);
    } else if (saved) {
      setCPendingDraft(saved); setCDraftSavedAt(null);
    } else {
      setCPendingDraft(null); setCDraftSavedAt(null);
    }
    setClusterModal(true);
  };

  const toggleFeature = (feat: string) => {
    setCFeatures((prev) =>
      prev.includes(feat) ? prev.filter((item) => item !== feat) : [...prev, feat],
    );
  };

  const addCustomFeature = () => {
    const trimmed = newFeature.trim();
    if (!trimmed) return;
    setCFeatures((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setNewFeature('');
  };

  const saveCluster = async () => {
    const finalSlug = cSlug.trim() || slugify(cName);
    if (!SLUG_RE.test(finalSlug)) {
      showToast('Slug hanya boleh huruf kecil, angka, dan tanda hubung.', 'error');
      return;
    }
    setSaving(true);
    const body = {
      slug: finalSlug,
      name: cName.trim(),
      category: cCat,
      tagline: cTagline.trim(),
      description: cDesc.trim(),
      hero: cHero.trim(),
      hero_asset_id: cHeroAssetId,
      siteplan: cSiteplan.trim() || null,
      siteplan_asset_id: cSiteplanAssetId,
      video: cVideo.trim() || null,
      video_asset_id: cVideoAssetId,
      source: cSource.trim() || null,
      label: cLabel.trim() || null,
      availability: cAvail.trim() || null,
      features: cFeatures,
      is_published: cPublished,
      is_featured: cFeatured,
      sort_order: cSortOrder,
    };
    try {
      if (editingCluster) {
        await apiFetch(`/api/v1/admin/clusters/${editingCluster.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        showToast('Klaster berhasil diperbarui.');
      } else {
        await apiFetch('/api/v1/admin/clusters', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        showToast('Klaster baru berhasil ditambahkan.');
      }
      clearDraft(cDraftScope);
      if (!editingCluster) setCNewDraftMeta(null);
      setCPendingDraft(null);
      setCDraftSavedAt(null);
      setClusterModal(false);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan klaster.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteCluster = async (c: ClusterDetail) => {
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title: `Hapus klaster "${c.name}"?`,
      description: 'Yakin ingin menghapus klaster ini?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/clusters/${c.id}`, { method: 'DELETE' });
      showTrashUndoToast(`Klaster "${c.name}"`);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus klaster.', 'error');
    }
  };

  const openUnitModal = (clusterId: string, unit: UnitRecord | null) => {
    const parent = clusters.find((c) => c.id === clusterId);
    setUnitModal({ clusterId, unit });
    setUnitStep(0);
    setShowUSlug(false);
    setUName(unit?.name ?? '');
    setUSlug(unit?.slug ?? '');
    setUBuilding(String(unit?.building ?? 46));
    setULand(String(unit?.land ?? 78));
    setUBuildingLabel(unit?.building_label ?? '');
    setULandLabel(unit?.land_label ?? '');
    setUBeds(unit?.bedrooms ?? 2);
    setUBaths(unit?.bathrooms ?? 1);
    setUBedsLabel(unit?.bedrooms_label ?? '');
    setUBathsLabel(unit?.bathrooms_label ?? '');
    setUCars(unit?.carports ?? 1);
    setUFloors(unit?.floors ?? 1);
    setUNote(unit?.note ?? '');
    setUPriceLabel(unit?.price_label ?? '');
    setUImage(unit?.image ?? 'elara');
    setUImageAssetId(unit?.image_asset_id ?? null);
    setUFloorplan(unit?.floorplan ?? '');
    setUFloorplanAssetId(unit?.floorplan_asset_id ?? null);
    setUSold(unit?.is_sold ?? false);
    setUSortOrder(unit?.sort_order ?? parent?.units.length ?? 0);
    const saved = loadDraft<UnitDraft>(`unit:${clusterId}:${unit?.id ?? 'new'}`);
    setUPendingDraft(saved);
    setUDraftSavedAt(null);
  };

  const saveUnit = async () => {
    if (!unitModal) return;
    const finalSlug = uSlug.trim() || slugify(uName);
    if (!SLUG_RE.test(finalSlug)) {
      showToast('Slug unit hanya boleh huruf kecil, angka, dan tanda hubung.', 'error');
      return;
    }
    const building = parseLocaleDecimal(uBuilding);
    const land = parseLocaleDecimal(uLand);
    if (building === null || building < 0 || building > 99999) {
      showToast('Luas bangunan tidak valid (contoh: 46 atau 82,5).', 'error');
      return;
    }
    if (land === null || land < 0 || land > 99999) {
      showToast('Luas tanah tidak valid (contoh: 78 atau 96,5).', 'error');
      return;
    }

    setSaving(true);
    const body = {
      slug: finalSlug,
      name: uName.trim(),
      building,
      land,
      building_label: uBuildingLabel.trim() || null,
      land_label: uLandLabel.trim() || null,
      bedrooms: uBeds,
      bathrooms: uBaths,
      bedrooms_label: uBedsLabel.trim() || null,
      bathrooms_label: uBathsLabel.trim() || null,
      carports: uCars,
      floors: uFloors,
      note: uNote.trim() || null,
      price_label: uPriceLabel.trim() || null,
      image: uImage.trim(),
      floorplan: uFloorplan.trim() || null,
      image_asset_id: uImageAssetId,
      floorplan_asset_id: uFloorplanAssetId,
      is_sold: uSold,
      sort_order: uSortOrder,
    };
    try {
      if (unitModal.unit) {
        await apiFetch(`/api/v1/admin/clusters/${unitModal.clusterId}/units/${unitModal.unit.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        showToast('Unit berhasil diperbarui.');
      } else {
        await apiFetch(`/api/v1/admin/clusters/${unitModal.clusterId}/units`, {
          method: 'POST',
          body: JSON.stringify(body),
        });
        showToast('Unit baru berhasil ditambahkan.');
      }
      clearDraft(uDraftScope);
      setUPendingDraft(null);
      setUDraftSavedAt(null);
      setUnitModal(null);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan unit.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const deleteUnit = async (clusterId: string, u: UnitRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title: `Hapus unit "${u.name}"?`,
      description: 'Yakin ingin menghapus tipe rumah ini?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/clusters/${clusterId}/units/${u.id}`, { method: 'DELETE' });
      showTrashUndoToast(`Unit "${u.name}"`);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus unit.', 'error');
    }
  };

  const addGalleryPhoto = async () => {
    if (!galleryCluster || !gKey.trim()) return;
    setGSaving(true);
    try {
      await apiFetch(`/api/v1/admin/clusters/${galleryCluster.id}/gallery/items`, {
        method: 'POST',
        body: JSON.stringify({
          image_key: gKey.trim(),
          caption: gCaption.trim(),
          asset_id: gAssetId,
        }),
      });
      setGKey('');
      setGCaption('');
      setGAssetId(null);
      showToast('Foto galeri ditambahkan.');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah foto galeri.', 'error');
    } finally {
      setGSaving(false);
    }
  };

  const deleteGalleryPhoto = async (itemId: string) => {
    if (!galleryCluster) return;
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title: 'Hapus foto galeri ini?',
      description: 'Yakin ingin menghapus foto ini dari galeri?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/clusters/${galleryCluster.id}/gallery/items/${itemId}`, {
        method: 'DELETE',
      });
      showTrashUndoToast('Foto galeri');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus foto.', 'error');
    }
  };

  const parsedBuilding = parseLocaleDecimal(uBuilding);
  const parsedLand = parseLocaleDecimal(uLand);
  const clusterCanProceed =
    clusterStep === 0
      ? Boolean(cName.trim() && cTagline.trim())
      : clusterStep === 1
        ? Boolean(cDesc.trim())
        : Boolean(cHero.trim());

  const unitCanProceed =
    unitStep === 0
      ? Boolean(uName.trim() && uImage.trim())
      : unitStep === 1
        ? parsedBuilding !== null && parsedBuilding >= 0 && parsedLand !== null && parsedLand >= 0 && uFloors >= 1
        : true;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Klaster & Unit"
        description="Kelola daftar proyek residensial, komersial, galeri foto, serta spesifikasi tipe rumah."
        countLabel={`${clusters.length} klaster`}
        actionLabel={canWrite ? 'Tambah Klaster' : undefined}
        onAction={canWrite ? () => openClusterModal(null) : undefined}
      />

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama klaster..."
        activeTab={tab}
        onTabChange={setTab}
        tabs={[
          { key: 'all', label: 'Semua' },
          { key: 'residential', label: 'Hunian' },
          { key: 'commercial', label: 'Komersial' },
        ]}
      />

      {canWrite && cNewDraftMeta && (
        <SavedDraftCard
          label="klaster baru"
          savedAt={cNewDraftMeta}
          onResume={() => openClusterModal(null, true)}
          onDiscard={() => {
            clearDraft('cluster:new');
            setCNewDraftMeta(null);
            showToast('Draf klaster dihapus.', 'info');
          }}
        />
      )}

      {loading ? (
        <div className={`rounded-2xl p-10 text-center text-xs text-tki-muted ${card}`}>
          Memuat data klaster...
        </div>
      ) : filtered.length === 0 ? (
        <div className={`rounded-2xl p-10 text-center text-xs text-tki-muted ${card}`}>
          Belum ada klaster yang cocok.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((c) => {
            const expanded = expandedId === c.id;
            const galleryCount = c.gallery_items?.length ?? c.gallery.length;
            return (
              <div key={c.id} className={`rounded-2xl p-5 ${card}`}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start">
                    <div className="relative h-36 w-full shrink-0 overflow-hidden rounded-xl border border-slate-200/80 sm:h-24 sm:w-36 dark:border-white/10">
                      <MediaThumb
                        src={c.hero || c.gallery[0]}
                        alt={`Tampak klaster ${c.name}`}
                        className="h-full w-full"
                        fallbackIcon={<Building2 className="h-6 w-6 opacity-60" />}
                        fallbackText="Belum ada foto"
                      />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">{c.name}</h3>
                        <StatusPill label={c.category === 'commercial' ? 'Komersial' : 'Hunian'} tone="green" />
                        <StatusPill label={c.is_published ? 'Publik' : 'Draf'} tone={c.is_published ? 'neutral' : 'amber'} />
                        {c.is_featured === false && <StatusPill label="Tidak disorot" tone="neutral" />}
                      </div>
                      <p className="mt-0.5 text-xs text-tki-muted">
                        <code>/{c.slug}</code> · {c.units.length} tipe unit · {galleryCount} foto · {c.availability ?? '-'}
                      </p>
                      <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-tki-muted dark:text-zinc-300/70">
                        {c.tagline}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setGalleryCluster(c)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
                        isDark ? 'border-white/10 bg-white/[0.06] hover:bg-white/12' : 'border-black/[0.08] bg-[#f1f5f9] hover:bg-[#e7e4db]'
                      }`}
                    >
                      <Images className="h-3.5 w-3.5" />
                      Galeri ({galleryCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : c.id)}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
                        isDark ? 'border-white/10 bg-white/[0.06] hover:bg-white/12' : 'border-black/[0.08] bg-[#f1f5f9] hover:bg-[#e7e4db]'
                      }`}
                    >
                      Unit ({c.units.length})
                      {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                    {canWrite && (
                      <>
                        <button
                          type="button"
                          onClick={() => openClusterModal(c)}
                          aria-label="Edit klaster"
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-black/[0.08] bg-white text-tki-ink hover:bg-[#f5f6f7] dark:border-white/10 dark:bg-white/[0.06] dark:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteCluster(c)}
                          aria-label="Hapus klaster"
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="mt-5 border-t border-black/[0.07] pt-4 dark:border-white/[0.08]">
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-xs font-bold">Daftar Tipe Unit</p>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openUnitModal(c.id, null)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-tki-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-tki-ink-hover dark:bg-white dark:text-tki-ink"
                        >
                          <Plus className="h-3 w-3 text-tki-bright dark:text-tki-accent" />
                          Tambah Unit
                        </button>
                      )}
                    </div>
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {c.units.map((u) => (
                        <div
                          key={u.id}
                          className={`overflow-hidden rounded-xl border ${isDark ? 'border-white/[0.08] bg-white/[0.03]' : 'border-slate-200/80 bg-white shadow-2xs'}`}
                        >
                          <div className="relative h-36 w-full overflow-hidden">
                            <MediaThumb
                              src={u.image || c.hero}
                              alt={`Tipe unit ${u.name}`}
                              className="h-full w-full"
                              fallbackIcon={<Home className="h-6 w-6 opacity-60" />}
                              fallbackText="Belum ada foto"
                            />
                            <div className="absolute top-2.5 right-2.5">
                              <StatusPill label={u.is_sold ? 'Terjual' : 'Tersedia'} tone={u.is_sold ? 'rose' : 'green'} />
                            </div>
                          </div>
                          <div className="p-4">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold">{u.name}</p>
                                <p className="text-[11px] text-tki-muted">/{u.slug}</p>
                              </div>
                              {u.floorplan && (
                                <div className="h-10 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200/80 bg-slate-50 dark:border-white/10 dark:bg-white/[0.06]" title="Denah unit">
                                  <MediaThumb
                                    src={u.floorplan}
                                    alt={`Denah ${u.name}`}
                                    className="h-full w-full"
                                  />
                                </div>
                              )}
                            </div>
                            <p className="mt-2.5 text-xs tabular-nums text-tki-muted dark:text-zinc-300/70">
                              LB {u.building_label || u.building} m² · LT {u.land_label || u.land} m² · {u.floors} lt
                            </p>
                            <p className="mt-0.5 text-[11px] tabular-nums text-tki-muted">
                              {u.bedrooms_label || u.bedrooms} KT · {u.bathrooms_label || u.bathrooms} KM · {u.carports} Carport
                            </p>
                            {u.price_label && <p className="mt-1 text-[11px] font-semibold text-tki-accent dark:text-tki-bright">{u.price_label}</p>}
                            {canWrite && (
                              <div className="mt-3 flex gap-3 border-t border-slate-100 pt-2.5 dark:border-white/[0.06]">
                                <button type="button" onClick={() => openUnitModal(c.id, u)} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">
                                  Edit
                                </button>
                                <button type="button" onClick={() => void deleteUnit(c.id, u)} className="cursor-pointer text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-300">
                                  Hapus
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Guided Flow: Tambah / Edit Klaster */}
      <GuidedFlowModal
        open={clusterModal}
        title={editingCluster ? `Edit Klaster · ${editingCluster.name}` : 'Tambah Klaster Baru'}
        steps={[
          { title: 'Identitas', subtitle: 'Nama proyek, jenis kawasan, dan tagline singkat.' },
          { title: 'Detail', subtitle: 'Cerita proyek, status ketersediaan, dan keunggulan.' },
          { title: 'Media & Terbitkan', subtitle: 'Pilih gambar utama, siteplan, dan status tayang.' },
        ]}
        activeStep={clusterStep}
        onStepChange={setClusterStep}
        onClose={() => setClusterModal(false)}
        onSubmit={() => void saveCluster()}
        submitting={saving}
        submitLabel={editingCluster ? 'Simpan Perubahan' : 'Simpan Klaster'}
        canProceed={clusterCanProceed}
        previewTitle="Pratinjau Kartu Klaster"
        preview={
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm dark:border-white/10 dark:bg-tki-surface">
            <MediaThumb
              src={cHero}
              alt={cName || 'Foto klaster'}
              className="h-44 w-full"
              fallbackIcon={<Building2 className="h-6 w-6 opacity-60" />}
              fallbackText={cHero ? `Foto: ${cHero}` : 'Belum ada gambar utama'}
            />
            <div className="space-y-2.5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold text-tki-accent uppercase dark:text-tki-bright">
                  {cCat === 'commercial' ? 'Komersial' : 'Hunian'}
                </span>
                <StatusPill label={cPublished ? 'Publik' : 'Draf'} tone={cPublished ? 'green' : 'amber'} />
              </div>
              <h4 className="font-[family-name:var(--font-display)] text-lg font-bold">
                {cName.trim() || 'Nama Klaster'}
              </h4>
              <p className="text-xs font-medium text-tki-muted dark:text-zinc-300">
                {cTagline.trim() || 'Tagline singkat klaster'}
              </p>
              <p className="text-xs leading-relaxed text-tki-muted dark:text-zinc-400">
                {cDesc.trim() || 'Deskripsi lengkap klaster akan muncul di sini.'}
              </p>
              {cFeatures.length > 0 && (
                <div className="flex flex-wrap gap-1.5 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
                  {cFeatures.map((feat) => (
                    <span key={feat} className="rounded-full bg-tki-tint px-2.5 py-0.5 text-[10.5px] font-medium text-tki-accent-hover dark:bg-tki-bright/15 dark:text-tki-bright">
                      {feat}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        }
      >
        <DraftStatusBar
          savedAt={cDraftSavedAt}
          pendingRestoreAt={cPendingDraft?.savedAt ?? null}
          onRestore={() => {
            if (!cPendingDraft) return;
            applyClusterDraft(cPendingDraft.data);
            setCDraftSavedAt(cPendingDraft.savedAt);
            setCPendingDraft(null);
          }}
          onDiscard={() => {
            clearDraft(cDraftScope);
            if (!editingCluster) setCNewDraftMeta(null);
            setCPendingDraft(null);
            setCDraftSavedAt(null);
            showToast('Draf klaster dihapus.', 'info');
          }}
        />
        {clusterStep === 0 && (
          <div className="space-y-4">
            <div>
              <label className={label}>Nama Klaster</label>
              <input
                className={input}
                placeholder="Mis. Gardenville Residence"
                value={cName}
                onChange={(e) => {
                  setCName(e.target.value);
                  if (!editingCluster && !showCSlug) setCSlug(slugify(e.target.value));
                }}
              />
              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-tki-muted">
                <span>Alamat URL: <code className="font-mono">/{cSlug || slugify(cName) || '...'}</code></span>
                <button type="button" onClick={() => setShowCSlug((v) => !v)} className="cursor-pointer font-medium text-tki-accent hover:underline dark:text-tki-bright">
                  {showCSlug ? 'Tutup' : 'Ubah'}
                </button>
              </div>
              {showCSlug && <input className={input} value={cSlug} onChange={(e) => setCSlug(e.target.value)} />}
            </div>

            <div>
              <label className={label}>Jenis Kawasan</label>
              <div className="mt-1.5 grid grid-cols-2 gap-3">
                {(
                  [
                    ['residential', 'Hunian', 'Rumah tinggal keluarga', Home],
                    ['commercial', 'Komersial', 'Ruko, SOHO, atau area usaha', Store],
                  ] as const
                ).map(([val, titleText, sub, Icon]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setCCat(val)}
                    className={`cursor-pointer rounded-xl border p-4 text-left transition-colors duration-150 ${
                      cCat === val
                        ? 'border-tki-ink bg-tki-ink text-white dark:border-white dark:bg-white dark:text-tki-ink'
                        : 'border-black/[0.08] bg-[#f1f5f9] hover:border-black/20 dark:border-white/10 dark:bg-tki-elev-2'
                    }`}
                  >
                    <Icon className={`h-5 w-5 ${cCat === val ? 'text-tki-bright dark:text-tki-accent' : 'text-tki-muted'}`} />
                    <p className="mt-2 text-sm font-bold">{titleText}</p>
                    <p className="mt-0.5 text-[11px] opacity-75">{sub}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={label}>Tagline Singkat</label>
              <input className={input} placeholder="Mis. Rumah satu dan dua lantai bernuansa hijau" value={cTagline} onChange={(e) => setCTagline(e.target.value)} />
            </div>
          </div>
        )}

        {clusterStep === 1 && (
          <div className="space-y-4">
            <div>
              <label className={label}>Deskripsi Klaster</label>
              <textarea className={input} rows={4} placeholder="Ceritakan keunggulan lokasi dan konsep lingkungan..." value={cDesc} onChange={(e) => setCDesc(e.target.value)} />
            </div>

            <div>
              <label className={label}>Status Ketersediaan</label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {AVAILABILITY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCAvail(preset)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                      cAvail === preset
                        ? 'border-tki-ink bg-tki-ink text-white dark:border-white dark:bg-white dark:text-tki-ink'
                        : 'border-black/10 bg-[#f1f5f9] text-[#334155] dark:border-white/12 dark:bg-tki-elev-2 dark:text-zinc-300'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input className={input} value={cAvail} onChange={(e) => setCAvail(e.target.value)} placeholder="Atau ketik status kustom..." />
            </div>

            <div>
              <label className={label}>Keunggulan (klik untuk pilih)</label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {SUGGESTED_FEATURES.map((feat) => {
                  const selected = cFeatures.includes(feat);
                  return (
                    <button
                      key={feat}
                      type="button"
                      onClick={() => toggleFeature(feat)}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                        selected
                          ? 'border-tki-accent bg-tki-tint text-tki-accent-hover dark:border-tki-bright dark:bg-tki-bright/15 dark:text-tki-bright'
                          : 'border-black/10 bg-[#f1f5f9] text-tki-muted dark:border-white/12 dark:bg-tki-elev-2 dark:text-zinc-300'
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {feat}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2.5 flex gap-2">
                <input
                  className="flex-1 rounded-lg border border-black/[0.12] bg-[#f1f5f9] px-3.5 py-2 text-xs outline-none dark:border-white/12 dark:bg-tki-elev-2 dark:text-white"
                  placeholder="Tambah keunggulan lain..."
                  value={newFeature}
                  onChange={(e) => setNewFeature(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomFeature();
                    }
                  }}
                />
                <button type="button" onClick={addCustomFeature} className="cursor-pointer rounded-lg border border-black/10 bg-white px-3.5 text-xs font-semibold text-tki-ink dark:border-white/12 dark:bg-white/[0.08] dark:text-white">
                  Tambah
                </button>
              </div>
            </div>
          </div>
        )}

        {clusterStep === 2 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <label className={label}>Gambar Utama (Hero)</label>
                  {canReadMedia && (
                    <button type="button" onClick={() => setPickerTarget('cHero')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">Pilih</button>
                  )}
                </div>
                <input className={input} placeholder="edelweiss" value={cHero} onChange={(e) => setCHero(e.target.value)} />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className={label}>Siteplan (opsional)</label>
                  {canReadMedia && (
                    <button type="button" onClick={() => setPickerTarget('cSiteplan')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">Pilih</button>
                  )}
                </div>
                <input className={input} placeholder="siteplan-gardenville" value={cSiteplan} onChange={(e) => setCSiteplan(e.target.value)} />
              </div>
              <div>
                <label className={label}>Label Singkat (opsional)</label>
                <input className={input} value={cLabel} onChange={(e) => setCLabel(e.target.value)} placeholder="Klaster baru" />
              </div>
              <div>
                <label className={label}>Sumber / Keterangan (opsional)</label>
                <input className={input} value={cSource} onChange={(e) => setCSource(e.target.value)} />
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={cFeatured} onChange={(e) => setCFeatured(e.target.checked)} />
              Tampilkan di bagian sorotan beranda (maks. 6 klaster)
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  [true, 'Publikasikan', 'Langsung tampil di website & API'],
                  [false, 'Simpan sebagai Draf', 'Hanya terlihat di dashboard admin'],
                ] as const
              ).map(([val, titleText, sub]) => (
                <button
                  key={titleText}
                  type="button"
                  onClick={() => setCPublished(val)}
                  className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors duration-150 ${
                    cPublished === val
                      ? 'border-tki-ink bg-tki-ink text-white dark:border-white dark:bg-white dark:text-tki-ink'
                      : 'border-black/[0.08] bg-[#f1f5f9] dark:border-white/10 dark:bg-tki-elev-2'
                  }`}
                >
                  <p className="text-xs font-bold">{titleText}</p>
                  <p className="mt-0.5 text-[11px] opacity-75">{sub}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </GuidedFlowModal>

      {/* Guided Flow: Tambah / Edit Unit */}
      <GuidedFlowModal
        open={unitModal !== null}
        title={unitModal?.unit ? `Edit Unit · ${unitModal.unit.name}` : 'Tambah Tipe Unit'}
        steps={[
          { title: 'Nama & Foto', subtitle: 'Identitas tipe rumah, foto, dan denah.' },
          { title: 'Ukuran & Ruang', subtitle: 'Atur luas tanah/bangunan (bisa koma) dan jumlah ruang.' },
          { title: 'Label & Status', subtitle: 'Tambahkan catatan harga/rentang opsional dan status jual.' },
        ]}
        activeStep={unitStep}
        onStepChange={setUnitStep}
        onClose={() => setUnitModal(null)}
        onSubmit={() => void saveUnit()}
        submitting={saving}
        submitLabel={unitModal?.unit ? 'Simpan Unit' : 'Tambahkan Unit'}
        canProceed={unitCanProceed}
        previewTitle="Pratinjau Kartu Tipe Unit"
        preview={
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm dark:border-white/10 dark:bg-tki-surface">
            <MediaThumb
              src={uImage}
              alt={uName || 'Foto unit'}
              className="h-44 w-full"
              fallbackIcon={<Home className="h-6 w-6 opacity-60" />}
              fallbackText={uImage ? `Foto: ${uImage}` : 'Belum ada foto unit'}
            />
            <div className="space-y-2.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-[family-name:var(--font-display)] text-lg font-bold">
                  {uName.trim() || 'Nama Tipe Unit'}
                </h4>
                <StatusPill label={uSold ? 'Terjual' : 'Tersedia'} tone={uSold ? 'rose' : 'green'} />
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f1f5f9] p-3 text-xs tabular-nums dark:bg-white/[0.04]">
                <div><span className="block text-[10px] text-tki-muted">Bangunan</span><strong>{uBuildingLabel || uBuilding || '-'} m²</strong></div>
                <div><span className="block text-[10px] text-tki-muted">Tanah</span><strong>{uLandLabel || uLand || '-'} m²</strong></div>
                <div><span className="block text-[10px] text-tki-muted">Kamar</span><strong>{uBedsLabel || uBeds} KT · {uBathsLabel || uBaths} KM</strong></div>
                <div><span className="block text-[10px] text-tki-muted">Parkir &amp; Lantai</span><strong>{uCars} mobil · {uFloors} lt</strong></div>
              </div>
              {uPriceLabel.trim() && (
                <p className="text-xs font-bold text-tki-accent dark:text-tki-bright">{uPriceLabel}</p>
              )}
              {uNote.trim() && (
                <p className="text-[11.5px] leading-relaxed text-tki-muted dark:text-zinc-400">{uNote}</p>
              )}
            </div>
          </div>
        }
      >
        <DraftStatusBar
          savedAt={uDraftSavedAt}
          pendingRestoreAt={uPendingDraft?.savedAt ?? null}
          onRestore={() => {
            if (!uPendingDraft) return;
            applyUnitDraft(uPendingDraft.data);
            setUDraftSavedAt(uPendingDraft.savedAt);
            setUPendingDraft(null);
          }}
          onDiscard={() => {
            clearDraft(uDraftScope);
            setUPendingDraft(null);
            setUDraftSavedAt(null);
            showToast('Draf unit dihapus.', 'info');
          }}
        />
        {unitStep === 0 && (
          <div className="space-y-4">
            <div>
              <label className={label}>Nama Tipe Unit</label>
              <input
                className={input}
                placeholder="Mis. Flora atau Type 98"
                value={uName}
                onChange={(e) => {
                  setUName(e.target.value);
                  if (!unitModal?.unit && !showUSlug) setUSlug(slugify(e.target.value));
                }}
              />
              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-tki-muted">
                <span>Alamat URL: <code className="font-mono">/{uSlug || slugify(uName) || '...'}</code></span>
                <button type="button" onClick={() => setShowUSlug((v) => !v)} className="cursor-pointer font-medium text-tki-accent hover:underline dark:text-tki-bright">
                  {showUSlug ? 'Tutup' : 'Ubah'}
                </button>
              </div>
              {showUSlug && <input className={input} value={uSlug} onChange={(e) => setUSlug(e.target.value)} />}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <label className={label}>Foto Unit</label>
                  {canReadMedia && (
                    <button type="button" onClick={() => setPickerTarget('uImage')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">Pilih</button>
                  )}
                </div>
                <input className={input} placeholder="flora" value={uImage} onChange={(e) => setUImage(e.target.value)} />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className={label}>Denah (opsional)</label>
                  {canReadMedia && (
                    <button type="button" onClick={() => setPickerTarget('uFloorplan')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">Pilih</button>
                  )}
                </div>
                <input className={input} placeholder="flora-denah" value={uFloorplan} onChange={(e) => setUFloorplan(e.target.value)} />
              </div>
            </div>
          </div>
        )}

        {unitStep === 1 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label}>Luas Bangunan (m²)</label>
                <input className={input} placeholder="46 atau 82,5" value={uBuilding} onChange={(e) => setUBuilding(e.target.value)} />
              </div>
              <div>
                <label className={label}>Luas Tanah (m²)</label>
                <input className={input} placeholder="78 atau 96,5" value={uLand} onChange={(e) => setULand(e.target.value)} />
              </div>
              <div>
                <label className={label}>Label Rentang LB (opsional)</label>
                <input className={input} placeholder="Mis. 72/83" value={uBuildingLabel} onChange={(e) => setUBuildingLabel(e.target.value)} />
              </div>
              <div>
                <label className={label}>Label Rentang LT (opsional)</label>
                <input className={input} placeholder="Mis. 66/72" value={uLandLabel} onChange={(e) => setULandLabel(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <NumberStepper label="Lantai" value={uFloors} min={1} max={20} onChange={setUFloors} />
              <NumberStepper label="Kamar Tidur" value={uBeds} min={0} max={50} onChange={setUBeds} />
              <NumberStepper label="Kamar Mandi" value={uBaths} min={0} max={50} onChange={setUBaths} />
              <NumberStepper label="Carport" value={uCars} min={0} max={20} onChange={setUCars} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={label}>Label Kamar Tidur (opsional)</label><input className={input} placeholder="Mis. 4+1" value={uBedsLabel} onChange={(e) => setUBedsLabel(e.target.value)} /></div>
              <div><label className={label}>Label Kamar Mandi (opsional)</label><input className={input} placeholder="Mis. 3+1" value={uBathsLabel} onChange={(e) => setUBathsLabel(e.target.value)} /></div>
            </div>
          </div>
        )}

        {unitStep === 2 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={label}>Label Harga (opsional)</label><input className={input} placeholder="Mis. Mulai Rp 1,2 M" value={uPriceLabel} onChange={(e) => setUPriceLabel(e.target.value)} /></div>
              <div><label className={label}>Catatan Unit (opsional)</label><input className={input} placeholder="Mis. Tersedia posisi hook" value={uNote} onChange={(e) => setUNote(e.target.value)} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  [false, 'Tersedia', 'Masih bisa dipesan pengunjung'],
                  [true, 'Terjual', 'Tandai sebagai sold out'],
                ] as const
              ).map(([val, titleText, sub]) => (
                <button
                  key={titleText}
                  type="button"
                  onClick={() => setUSold(val)}
                  className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors duration-150 ${
                    uSold === val
                      ? 'border-tki-ink bg-tki-ink text-white dark:border-white dark:bg-white dark:text-tki-ink'
                      : 'border-black/[0.08] bg-[#f1f5f9] dark:border-white/10 dark:bg-tki-elev-2'
                  }`}
                >
                  <p className="text-xs font-bold">{titleText}</p>
                  <p className="mt-0.5 text-[11px] opacity-75">{sub}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </GuidedFlowModal>

      {/* Gallery Editor Modal */}
      <AdminModal
        open={galleryCluster !== null}
        title={galleryCluster ? `Galeri · ${galleryCluster.name}` : 'Galeri'}
        subtitle="Tambahkan atau hapus foto galeri klaster secara langsung."
        onClose={() => setGalleryCluster(null)}
        maxWidth="max-w-2xl"
      >
        {galleryCluster && (
          <div className="space-y-4">
            {canWrite && (
              <div className="grid gap-2.5 rounded-xl bg-[#f1f5f9] p-3.5 sm:grid-cols-12 sm:items-end dark:bg-white/[0.04]">
                <div className="sm:col-span-5">
                  <div className="flex items-center justify-between">
                    <label className={label}>Foto / Image Key</label>
                    {canReadMedia && (
                      <button type="button" onClick={() => setPickerTarget('gallery')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">Pilih</button>
                    )}
                  </div>
                  <input className={input} value={gKey} onChange={(e) => setGKey(e.target.value)} placeholder="flora" />
                </div>
                <div className="sm:col-span-4">
                  <label className={label}>Keterangan</label>
                  <input className={input} value={gCaption} onChange={(e) => setGCaption(e.target.value)} placeholder="Tampak depan rumah" />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="button"
                    disabled={gSaving || !gKey.trim()}
                    onClick={() => void addGalleryPhoto()}
                    className="h-[38px] w-full cursor-pointer rounded-lg bg-tki-ink text-xs font-semibold text-white disabled:opacity-45 dark:bg-white dark:text-tki-ink"
                  >
                    {gSaving ? 'Menambah...' : 'Tambah Foto'}
                  </button>
                </div>
              </div>
            )}

            {(galleryCluster.gallery_items?.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-xs text-tki-muted">Belum ada foto di galeri klaster ini.</p>
            ) : (
              <div className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.08] dark:divide-white/[0.06] dark:border-white/10">
                {(galleryCluster.gallery_items ?? []).map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200/80 dark:border-white/10">
                        <MediaThumb
                          src={item.image_key}
                          alt={item.caption || item.image_key}
                          className="h-full w-full"
                          fallbackIcon={<Images className="h-4 w-4 opacity-50" />}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11px] font-semibold">{item.image_key}</p>
                        <p className="truncate text-[11px] text-tki-muted">{item.caption || '-'}</p>
                      </div>
                    </div>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => void deleteGalleryPhoto(item.id)}
                        className="cursor-pointer rounded-lg bg-rose-50 p-1.5 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                        aria-label="Hapus foto galeri"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </AdminModal>

      <AssetPickerModal
        open={pickerTarget !== null}
        allowedKinds={pickerTarget === 'uFloorplan' || pickerTarget === 'cSiteplan' ? ['floorplan', 'image'] : ['image', 'hero']}
        onClose={() => setPickerTarget(null)}
        onSelect={(asset, url) => {
          if (pickerTarget === 'cHero') {
            setCHero(url);
            setCHeroAssetId(asset.id);
          } else if (pickerTarget === 'cSiteplan') {
            setCSiteplan(url);
            setCSiteplanAssetId(asset.id);
          } else if (pickerTarget === 'uImage') {
            setUImage(url);
            setUImageAssetId(asset.id);
          } else if (pickerTarget === 'uFloorplan') {
            setUFloorplan(url);
            setUFloorplanAssetId(asset.id);
          } else if (pickerTarget === 'gallery') {
            setGKey(url);
            setGAssetId(asset.id);
          }
        }}
      />
    </div>
  );
}
