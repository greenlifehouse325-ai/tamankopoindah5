import { Box, Camera, Edit3, ExternalLink, EyeOff, Home, Layers, Map, Plus, Send, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AdminModal } from '../components/AdminModal';
import { MediaThumb, PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { DraftStatusBar, SavedDraftCard } from '../components/DraftBanner';
import { GuidedFlowModal } from '../components/GuidedFlowModal';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, formatDateTime, parseLocaleDecimal, slugify } from '../lib/api';
import { PUBLIC_SITE_URL } from '../lib/media-ref';
import { clearDraft, loadDraft, useAutoSaveDraft } from '../lib/use-draft';
import type { AssetRecord, ClusterDetail, CursorPage, Model3dRecord } from '../lib/types';

interface ModelDraft {
  step: number;
  title: string;
  slug: string;
  clusterSlug: string;
  unitSlug: string;
  kind: Model3dRecord['kind'];
  floorLevel: string;
  format: Model3dRecord['format'];
  version: string;
  widthM: string;
  depthM: string;
  meshAssetId: string;
  packedAssetId: string;
  lightAssetId: string;
  mobileAssetId: string;
  moodAssetId: string;
  isPublished: boolean;
}

interface RoomPoseDraft {
  label: string;
  pose_x: string;
  pose_y: string;
  target_x: string;
  target_y: string;
  pitch: string;
}

interface ModelDetailPayload {
  model: Model3dRecord;
  rooms: Array<{
    id: string;
    label: string;
    pose_x: number;
    pose_y: number;
    target_x: number;
    target_y: number;
    pitch: number;
  }>;
  walkable: {
    grid_width: number;
    grid_height: number;
  } | null;
}

const KIND_CARDS: Array<{
  value: Model3dRecord['kind'];
  label: string;
  desc: string;
  icon: typeof Box;
}> = [
  { value: 'house', label: 'Rumah', desc: 'Model 3D unit utuh', icon: Home },
  { value: 'floor', label: 'Lantai', desc: 'Potongan per lantai', icon: Layers },
  { value: 'open_house', label: 'Open House', desc: 'Tur interaktif interior', icon: Sparkles },
  { value: 'street', label: 'Jalan', desc: 'Lingkungan & jalan', icon: Map },
];

const KIND_LABELS: Record<Model3dRecord['kind'], string> = {
  house: 'Rumah',
  floor: 'Lantai',
  open_house: 'Open House',
  street: 'Jalan / Lingkungan',
};

export function Models3dPage() {
  const { showToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card, input, label } = useAdminTheme();
  const canWrite = hasPermission('models3d:write');
  const canReadMedia = hasPermission('media:read');

  const [models, setModels] = useState<Model3dRecord[]>([]);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [clusters, setClusters] = useState<ClusterDetail[]>([]);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('all');

  const [modal, setModal] = useState(false);
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState<Model3dRecord | null>(null);
  const [slug, setSlug] = useState('');
  const [showSlug, setShowSlug] = useState(false);
  const [title, setTitle] = useState('');
  const [clusterSlug, setClusterSlug] = useState('');
  const [unitSlug, setUnitSlug] = useState('');
  const [kind, setKind] = useState<Model3dRecord['kind']>('house');
  const [floorLevel, setFloorLevel] = useState('0');
  const [format, setFormat] = useState<Model3dRecord['format']>('tki_bin_v1');
  const [version, setVersion] = useState('1');
  const [widthM, setWidthM] = useState('');
  const [depthM, setDepthM] = useState('');
  const [meshAssetId, setMeshAssetId] = useState('');
  const [packedAssetId, setPackedAssetId] = useState('');
  const [lightAssetId, setLightAssetId] = useState('');
  const [mobileAssetId, setMobileAssetId] = useState('');
  const [moodAssetId, setMoodAssetId] = useState('');
  const [isPublished, setIsPublished] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<{ savedAt: string; data: ModelDraft } | null>(null);
  const [newDraftMeta, setNewDraftMeta] = useState<string | null>(() => loadDraft<ModelDraft>('model3d:new')?.savedAt ?? null);

  const draftScope = editing ? `model3d:${editing.id}` : 'model3d:new';
  const currentDraft = useMemo<ModelDraft>(
    () => ({ step, title, slug, clusterSlug, unitSlug, kind, floorLevel, format, version, widthM, depthM, meshAssetId, packedAssetId, lightAssetId, mobileAssetId, moodAssetId, isPublished }),
    [step, title, slug, clusterSlug, unitSlug, kind, floorLevel, format, version, widthM, depthM, meshAssetId, packedAssetId, lightAssetId, mobileAssetId, moodAssetId, isPublished],
  );
  useAutoSaveDraft({
    enabled: modal && pendingDraft === null,
    scope: draftScope,
    data: currentDraft,
    hasContent: Boolean(title.trim() || clusterSlug.trim() || meshAssetId),
    onSaved: (iso) => {
      setDraftSavedAt(iso);
      if (!editing) setNewDraftMeta(iso);
    },
  });

  const applyDraft = (d: ModelDraft) => {
    setStep(d.step ?? 0);
    setTitle(d.title ?? '');
    setSlug(d.slug ?? '');
    setClusterSlug(d.clusterSlug ?? '');
    setUnitSlug(d.unitSlug ?? '');
    setKind(d.kind ?? 'house');
    setFloorLevel(d.floorLevel ?? '0');
    setFormat(d.format ?? 'tki_bin_v1');
    setVersion(d.version ?? '1');
    setWidthM(d.widthM ?? '');
    setDepthM(d.depthM ?? '');
    setMeshAssetId(d.meshAssetId ?? '');
    setPackedAssetId(d.packedAssetId ?? '');
    setLightAssetId(d.lightAssetId ?? '');
    setMobileAssetId(d.mobileAssetId ?? '');
    setMoodAssetId(d.moodAssetId ?? '');
    setIsPublished(Boolean(d.isPublished));
  };

  const [roomsModal, setRoomsModal] = useState<Model3dRecord | null>(null);
  const [roomsDraft, setRoomsDraft] = useState<RoomPoseDraft[]>([]);
  const [roomsWalkableInfo, setRoomsWalkableInfo] = useState<string | null>(null);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsLoadError, setRoomsLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, clusterList] = await Promise.all([
        apiFetch<Model3dRecord[]>('/api/v1/admin/models3d'),
        hasPermission('content:read') ? apiFetch<ClusterDetail[]>('/api/v1/admin/clusters').catch(() => []) : Promise.resolve([]),
      ]);
      setModels(list);
      setClusters(clusterList);
      if (canReadMedia) {
        const page = await apiFetch<CursorPage<AssetRecord>>('/api/v1/admin/media?status=active&limit=100');
        setAssets(page.items);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat model 3D.', 'error');
    }
  }, [canReadMedia, hasPermission, showToast]);

  const resolveModelPreview = useCallback(
    (m: { cluster_slug: string | null; unit_slug: string | null; slug: string }) => {
      const byUnit = m.unit_slug
        ? clusters.flatMap((c) => c.units).find((u) => u.slug === m.unit_slug)
        : clusters.flatMap((c) => c.units).find((u) => m.slug.toLowerCase().includes(u.slug.toLowerCase()));
      if (byUnit?.image) return byUnit.image;
      const byCluster = m.cluster_slug ? clusters.find((c) => c.slug === m.cluster_slug) : null;
      if (byCluster?.hero) return byCluster.hero;
      return null;
    },
    [clusters],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const meshOptions = useMemo(
    () => assets.filter((a) => a.kind === 'model3d_mesh'),
    [assets],
  );
  const packedOptions = useMemo(
    () => assets.filter((a) => a.kind === 'model3d_packed'),
    [assets],
  );
  const textureOptions = useMemo(
    () => assets.filter((a) => a.kind === 'model3d_texture' || a.kind === 'image'),
    [assets],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models.filter((m) => {
      if (tab === 'published' && !m.is_published) return false;
      if (tab === 'draft' && m.is_published) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q) ||
        (m.cluster_slug ?? '').toLowerCase().includes(q)
      );
    });
  }, [models, search, tab]);

  const openModal = (m: Model3dRecord | null, autoRestore = false) => {
    setEditing(m);
    setStep(0);
    setShowSlug(false);
    setTitle(m?.title ?? '');
    setSlug(m?.slug ?? '');
    setClusterSlug(m?.cluster_slug ?? '');
    setUnitSlug(m?.unit_slug ?? '');
    setKind(m?.kind ?? 'house');
    setFloorLevel(String(m?.floor_level ?? 0));
    setFormat(m?.format ?? 'tki_bin_v1');
    setVersion(String(m?.version ?? 1));
    setWidthM(m?.width_m !== null && m?.width_m !== undefined ? String(m.width_m) : '');
    setDepthM(m?.depth_m !== null && m?.depth_m !== undefined ? String(m.depth_m) : '');
    setMeshAssetId(m?.mesh_asset_id ?? '');
    setPackedAssetId(m?.packed_mesh_asset_id ?? '');
    setLightAssetId(m?.light_asset_id ?? '');
    setMobileAssetId(m?.mobile_asset_id ?? '');
    setMoodAssetId(m?.mood_asset_id ?? '');
    setIsPublished(m?.is_published ?? false);
    const saved = loadDraft<ModelDraft>(m ? `model3d:${m.id}` : 'model3d:new');
    if (saved && autoRestore) {
      applyDraft(saved.data);
      setPendingDraft(null);
      setDraftSavedAt(saved.savedAt);
    } else if (saved) {
      setPendingDraft(saved);
      setDraftSavedAt(null);
    } else {
      setPendingDraft(null);
      setDraftSavedAt(null);
    }
    setModal(true);
  };

  const optStr = (v: string) => (v.trim() ? v.trim() : null);

  const save = async () => {
    const w = widthM.trim() ? parseLocaleDecimal(widthM) : null;
    const d = depthM.trim() ? parseLocaleDecimal(depthM) : null;
    if (widthM.trim() && (w === null || w <= 0 || w > 99999)) {
      showToast('Lebar model (m) harus lebih dari 0.', 'error');
      return;
    }
    if (depthM.trim() && (d === null || d <= 0 || d > 99999)) {
      showToast('Kedalaman model (m) harus lebih dari 0.', 'error');
      return;
    }
    if (unitSlug.trim() && !clusterSlug.trim()) {
      showToast('Isi klaster terlebih dahulu jika unit diisi.', 'error');
      return;
    }

    setSaving(true);
    const body = {
      slug: slug.trim() || slugify(title),
      title: title.trim(),
      cluster_slug: optStr(clusterSlug),
      unit_slug: optStr(unitSlug),
      kind,
      floor_level: Math.max(0, Math.min(10, Number(floorLevel) || 0)),
      format,
      version: Math.max(1, Number(version) || 1),
      width_m: w,
      depth_m: d,
      mesh_asset_id: optStr(meshAssetId),
      packed_mesh_asset_id: optStr(packedAssetId),
      light_asset_id: optStr(lightAssetId),
      mobile_asset_id: optStr(mobileAssetId),
      mood_asset_id: optStr(moodAssetId),
      is_published: isPublished,
      metadata: editing?.metadata ?? {},
    };
    try {
      if (editing) {
        await apiFetch(`/api/v1/admin/models3d/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) });
        showToast('Model 3D diperbarui.');
      } else {
        await apiFetch('/api/v1/admin/models3d', { method: 'POST', body: JSON.stringify(body) });
        showToast('Model 3D baru dibuat.');
      }
      clearDraft(draftScope);
      if (!editing) setNewDraftMeta(null);
      setPendingDraft(null);
      setDraftSavedAt(null);
      setModal(false);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan model 3D.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const publish = async (m: Model3dRecord) => {
    try {
      await apiFetch(`/api/v1/admin/models3d/${m.id}/publish`, { method: 'POST', body: '{}' });
      showToast(`"${m.title}" dipublikasikan.`);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mempublikasikan model.', 'error');
    }
  };

  const unpublish = async (m: Model3dRecord) => {
    try {
      await apiFetch(`/api/v1/admin/models3d/${m.id}/unpublish`, { method: 'POST', body: '{}' });
      showToast(`"${m.title}" dikembalikan ke draf.`);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menurunkan status model.', 'error');
    }
  };

  const remove = async (m: Model3dRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus Model 3D',
      title: `Hapus "${m.title}"?`,
      description: 'Metadata model, kamera ruangan, dan grid walkable terkait akan dihapus.',
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/models3d/${m.id}`, { method: 'DELETE' });
      showToast('Model 3D dihapus.');
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus model 3D.', 'error');
    }
  };

  const openRooms = async (m: Model3dRecord) => {
    setRoomsModal(m);
    setRoomsDraft([]);
    setRoomsWalkableInfo(null);
    setRoomsLoadError(null);
    setRoomsLoading(true);
    try {
      const detail = await apiFetch<ModelDetailPayload>(`/api/v1/admin/models3d/${m.id}`);
      setRoomsDraft(
        detail.rooms.map((r) => ({
          label: r.label,
          pose_x: String(r.pose_x),
          pose_y: String(r.pose_y),
          target_x: String(r.target_x),
          target_y: String(r.target_y),
          pitch: String(r.pitch),
        })),
      );
      setRoomsWalkableInfo(
        detail.walkable
          ? `Grid walkable aktif (${detail.walkable.grid_width} × ${detail.walkable.grid_height})`
          : 'Belum ada grid walkable',
      );
    } catch (err) {
      setRoomsLoadError(err instanceof Error ? err.message : 'Gagal memuat pose kamera.');
    } finally {
      setRoomsLoading(false);
    }
  };

  const saveRooms = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomsModal || roomsLoadError) return;
    const rooms = [];
    for (const r of roomsDraft) {
      if (!r.label.trim()) continue;
      const px = parseLocaleDecimal(r.pose_x);
      const py = parseLocaleDecimal(r.pose_y);
      const tx = parseLocaleDecimal(r.target_x);
      const ty = parseLocaleDecimal(r.target_y);
      const pitch = parseLocaleDecimal(r.pitch);
      if (px === null || py === null || tx === null || ty === null || pitch === null) {
        showToast(`Koordinat ruangan "${r.label}" harus berupa angka valid.`, 'error');
        return;
      }
      rooms.push({ label: r.label.trim(), pose_x: px, pose_y: py, target_x: tx, target_y: ty, pitch });
    }
    try {
      await apiFetch(`/api/v1/admin/models3d/${roomsModal.id}/rooms`, {
        method: 'PUT',
        body: JSON.stringify({ rooms }),
      });
      showToast(`Pose kamera "${roomsModal.title}" disimpan.`);
      setRoomsModal(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pose kamera.', 'error');
    }
  };

  const findAssetName = (id: string) => assets.find((a) => a.id === id)?.original_filename ?? 'Kosong';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tur 3D"
        description="Atur rumah 3D, hubungkan file mesh/packed dari Foto & File, dan simpan titik kamera ruangan."
        countLabel={`${models.length} model`}
        actionLabel={canWrite ? 'Tambah Tur 3D' : undefined}
        onAction={canWrite ? () => openModal(null) : undefined}
      />

      <SearchFilterBar
        activeTab={tab}
        onTabChange={setTab}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama model atau klaster..."
        tabs={[
          { key: 'all', label: 'Semua' },
          { key: 'published', label: 'Publik' },
          { key: 'draft', label: 'Draf' },
        ]}
      />

      {canWrite && newDraftMeta && (
        <SavedDraftCard
          label="model 3D baru"
          savedAt={newDraftMeta}
          onResume={() => openModal(null, true)}
          onDiscard={() => {
            clearDraft('model3d:new');
            setNewDraftMeta(null);
            showToast('Draf model 3D dihapus.', 'info');
          }}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {filtered.length === 0 ? (
          <div className={`col-span-full rounded-2xl p-12 text-center text-xs text-tki-muted ${card}`}>
            Belum ada model 3D yang cocok.
          </div>
        ) : (
          filtered.map((m) => {
            const previewKey = resolveModelPreview(m);
            const unitSlugMap: Record<string, string> = { peony: 'peony-c' };
            const mappedUnit = m.unit_slug ? (unitSlugMap[m.unit_slug] ?? m.unit_slug) : null;
            const liveUrl = m.cluster_slug
              ? `${PUBLIC_SITE_URL}/cluster/${m.cluster_slug}/${mappedUnit ? `#tipe-${mappedUnit}` : ''}`
              : `${PUBLIC_SITE_URL}/peta/`;
            return (
            <div key={m.id} className={`flex flex-col justify-between overflow-hidden rounded-2xl ${card}`}>
              <div>
                <div className="relative h-40 w-full overflow-hidden border-b border-slate-100 bg-tki-ink dark:border-white/[0.06]">
                  <MediaThumb
                    src={previewKey}
                    alt={`Pratinjau 3D ${m.title}`}
                    className="h-full w-full"
                    fallbackIcon={<Box className="h-8 w-8 text-tki-bright" />}
                    fallbackText="Pratinjau 3D"
                  />
                  <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-tki-ink/80 px-2.5 py-1 text-[10.5px] font-bold text-white backdrop-blur-xs">
                    <Box className="h-3 w-3 text-tki-bright" />
                    {KIND_LABELS[m.kind] ?? m.kind} · Lt {m.floor_level}
                  </div>
                  <div className="absolute top-3 right-3">
                    <StatusPill label={m.is_published ? 'Publik' : 'Draf'} tone={m.is_published ? 'green' : 'amber'} />
                  </div>
                </div>
                <div className="p-5 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-[family-name:var(--font-display)] text-base font-bold">{m.title}</h3>
                      <p className="font-mono text-[11px] text-tki-muted">{m.slug}</p>
                    </div>
                    <a
                      href={liveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-tki-ink px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-tki-accent-hover dark:bg-tki-bright dark:text-[#0b0f0d] dark:hover:bg-tki-bright-soft"
                    >
                      <Box className="h-3.5 w-3.5" />
                      Review Desain 3D
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    <StatusPill label={m.format} tone="neutral" />
                    <StatusPill label={`v${m.version}`} tone="neutral" />
                    {m.cluster_slug && <StatusPill label={`klaster: ${m.cluster_slug}`} tone="green" />}
                    {m.width_m && m.depth_m && <StatusPill label={`${m.width_m}×${m.depth_m} m`} tone="neutral" />}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#f1f5f9] p-3 text-[11px] dark:bg-white/[0.04]">
                    <div><span className="text-tki-muted">Model Utama:</span> <span className="font-mono">{m.mesh_asset_id ? m.mesh_asset_id.slice(0, 8) : '-'}</span></div>
                    <div><span className="text-tki-muted">Versi Ringan:</span> <span className="font-mono">{m.packed_mesh_asset_id ? m.packed_mesh_asset_id.slice(0, 8) : '-'}</span></div>
                    <div><span className="text-tki-muted">Cahaya:</span> <span className="font-mono">{m.light_asset_id ? m.light_asset_id.slice(0, 8) : '-'}</span></div>
                    <div><span className="text-tki-muted">Suasana:</span> <span className="font-mono">{m.mood_asset_id ? m.mood_asset_id.slice(0, 8) : '-'}</span></div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] px-5 py-3 dark:border-white/[0.06]">
                <span className="text-[10px] tabular-nums text-tki-muted">Diperbarui {formatDateTime(m.updated_at)}</span>
                {canWrite && (
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => void openRooms(m)} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-tki-ink hover:bg-[#f5f6f7] dark:border-white/10 dark:bg-white/[0.06] dark:text-white">
                      <Camera className="h-3.5 w-3.5" /> Ruangan
                    </button>
                    {m.is_published ? (
                      <button type="button" onClick={() => void unpublish(m)} className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-tki-soft px-2.5 py-1.5 text-[11px] font-semibold text-tki-accent-3 dark:bg-tki-bright/15 dark:text-tki-bright">
                        <EyeOff className="h-3 w-3" /> Jadikan Draf
                      </button>
                    ) : (
                      <button type="button" onClick={() => void publish(m)} className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-tki-accent px-2.5 py-1.5 text-[11px] font-bold text-white dark:bg-tki-bright dark:text-[#0b0f0d]">
                        <Send className="h-3 w-3" /> Publikasi
                      </button>
                    )}
                    <button type="button" onClick={() => openModal(m)} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-black/[0.08] bg-white text-tki-ink dark:border-white/10 dark:bg-white/[0.06] dark:text-white" aria-label="Edit model 3D">
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => void remove(m)} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300" aria-label="Hapus model 3D">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
            );
          })
        )}
      </div>

      {/* Guided Flow: Tambah / Edit Model 3D */}
      <GuidedFlowModal
        open={modal}
        title={editing ? `Edit Model 3D · ${editing.title}` : 'Tambah Model 3D Baru'}
        steps={[
          { title: 'Info Model', subtitle: 'Pilih jenis model, nama, versi, dan dimensi.' },
          { title: 'Hubungkan File', subtitle: 'Pilih file mesh, packed, dan tekstur aktif.' },
          { title: 'Konfirmasi', subtitle: 'Tentukan status publikasi dan cek ringkasan.' },
        ]}
        activeStep={step}
        onStepChange={setStep}
        onClose={() => setModal(false)}
        onSubmit={() => void save()}
        submitting={saving}
        submitLabel={editing ? 'Simpan Perubahan' : 'Simpan Model 3D'}
        canProceed={step === 0 ? Boolean(title.trim()) : true}
        previewTitle="Pratinjau Kartu Tur 3D"
        preview={
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm dark:border-white/10 dark:bg-tki-surface">
            <div className="relative h-40 w-full bg-tki-ink">
              <MediaThumb
                src={resolveModelPreview({ cluster_slug: clusterSlug || null, unit_slug: unitSlug || null, slug })}
                alt={title || 'Pratinjau 3D'}
                className="h-full w-full"
                fallbackIcon={<Box className="h-8 w-8 text-tki-bright" />}
                fallbackText="Pratinjau Model 3D"
              />
            </div>
            <div className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-[family-name:var(--font-display)] text-base font-bold">
                  {title.trim() || 'Nama Model 3D'}
                </h4>
                <p className="font-mono text-[11px] text-tki-muted">/{slug || slugify(title) || 'slug-model'}</p>
              </div>
              <StatusPill label={isPublished ? 'Publik' : 'Draf'} tone={isPublished ? 'green' : 'amber'} />
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10.5px]">
              <StatusPill label={KIND_LABELS[kind]} tone="neutral" />
              <StatusPill label={`v${version || 1} · Lt ${floorLevel || 0}`} tone="neutral" />
              {clusterSlug.trim() && <StatusPill label={`klaster: ${clusterSlug}`} tone="green" />}
              {widthM.trim() && depthM.trim() && <StatusPill label={`${widthM}×${depthM} m`} tone="neutral" />}
            </div>
            <div className="space-y-1.5 rounded-xl bg-[#f1f5f9] p-3 text-[11px] dark:bg-white/[0.04]">
              <p className="font-semibold">Kelengkapan file 3D:</p>
              <p>• Model 3D Utama: <strong>{meshAssetId ? findAssetName(meshAssetId) : 'Belum dipilih'}</strong></p>
              <p>• Versi Ringan (HP): <strong>{packedAssetId ? findAssetName(packedAssetId) : 'Belum dipilih'}</strong></p>
              <p>• Cahaya &amp; Bayangan: <strong>{lightAssetId ? findAssetName(lightAssetId) : 'Opsional'}</strong></p>
              <p>• Gambar Mobile: <strong>{mobileAssetId ? findAssetName(mobileAssetId) : 'Opsional'}</strong></p>
              <p>• Suasana Ruang: <strong>{moodAssetId ? findAssetName(moodAssetId) : 'Opsional'}</strong></p>
            </div>
            </div>
          </div>
        }
      >
        <DraftStatusBar
          savedAt={draftSavedAt}
          pendingRestoreAt={pendingDraft?.savedAt ?? null}
          onRestore={() => {
            if (!pendingDraft) return;
            applyDraft(pendingDraft.data);
            setDraftSavedAt(pendingDraft.savedAt);
            setPendingDraft(null);
          }}
          onDiscard={() => {
            clearDraft(draftScope);
            if (!editing) setNewDraftMeta(null);
            setPendingDraft(null);
            setDraftSavedAt(null);
            showToast('Draf dihapus.', 'info');
          }}
        />
        {step === 0 && (
          <div className="space-y-4">
            <div>
              <label className={label}>Nama Model 3D</label>
              <input
                className={input}
                placeholder="Mis. Flora Lantai 1"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!editing && !showSlug) setSlug(slugify(e.target.value));
                }}
              />
              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-tki-muted">
                <span>Alamat tampilan (otomatis dibuat): <code className="font-mono">/{slug || slugify(title) || '...'}</code></span>
                <button type="button" onClick={() => setShowSlug((v) => !v)} className="cursor-pointer font-medium text-tki-accent hover:underline dark:text-tki-bright">
                  {showSlug ? 'Tutup' : 'Ubah manual'}
                </button>
              </div>
              {showSlug && <input className={input} placeholder="nama-tautan-huruf-kecil" value={slug} onChange={(e) => setSlug(e.target.value)} />}
            </div>

            <div>
              <label className={label}>Jenis Model</label>
              <div className="mt-1.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {KIND_CARDS.map((kc) => {
                  const Icon = kc.icon;
                  const active = kind === kc.value;
                  return (
                    <button
                      key={kc.value}
                      type="button"
                      onClick={() => setKind(kc.value)}
                      className={`cursor-pointer rounded-xl border p-3 text-left transition-colors duration-150 ${
                        active
                          ? 'border-tki-ink bg-tki-ink text-white dark:border-white dark:bg-white dark:text-tki-ink'
                          : 'border-black/[0.08] bg-[#f1f5f9] dark:border-white/10 dark:bg-tki-elev-2'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-tki-bright dark:text-tki-accent' : 'text-tki-muted'}`} />
                      <p className="mt-2 text-xs font-bold">{kc.label}</p>
                      <p className="mt-0.5 text-[10px] opacity-75">{kc.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={label}>Klaster (opsional)</label><input className={input} placeholder="gardenville" value={clusterSlug} onChange={(e) => setClusterSlug(e.target.value)} /></div>
              <div><label className={label}>Unit (opsional)</label><input className={input} placeholder="flora" value={unitSlug} onChange={(e) => setUnitSlug(e.target.value)} /></div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div>
                <label className={label}>Jenis File 3D</label>
                <select className={input} value={format} onChange={(e) => setFormat(e.target.value as Model3dRecord['format'])}>
                  <option value="tki_bin_v1">Standar TKI (.bin)</option>
                  <option value="glb">GLB (umum)</option>
                  <option value="gltf">glTF (umum)</option>
                </select>
              </div>
              <div><label className={label}>Versi</label><input className={input} type="number" min="1" value={version} onChange={(e) => setVersion(e.target.value)} /></div>
              <div><label className={label}>Lantai</label><input className={input} type="number" min="0" max="10" value={floorLevel} onChange={(e) => setFloorLevel(e.target.value)} /></div>
              <div><label className={label}>Lebar (m)</label><input className={input} placeholder="7,0" value={widthM} onChange={(e) => setWidthM(e.target.value)} /></div>
              <div><label className={label}>Dalam (m)</label><input className={input} placeholder="7,1" value={depthM} onChange={(e) => setDepthM(e.target.value)} /></div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <p className="rounded-xl border border-tki-accent/15 bg-tki-tint/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-tki-accent-hover dark:border-tki-bright/20 dark:bg-tki-bright/10 dark:text-tki-bright-soft">
              Semua file di bawah ini disiapkan terlebih dahulu oleh tim desain/developer di menu <strong>Foto &amp; File</strong>. Pilih sesuai namanya di masing-masing kolom.
            </p>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className={label}>File Model 3D Utama</label>
                <select className={input} value={meshAssetId} onChange={(e) => setMeshAssetId(e.target.value)}>
                  <option value="">Belum dipilih</option>
                  {meshOptions.map((a) => <option key={a.id} value={a.id}>{a.original_filename}</option>)}
                </select>
                <p className="mt-1 text-[10.5px] text-tki-muted">Bentuk utama bangunan/ruangan 3D (.bin atau .glb).</p>
              </div>
              <div>
                <label className={label}>File 3D Versi Ringan (HP / Cepat)</label>
                <select className={input} value={packedAssetId} onChange={(e) => setPackedAssetId(e.target.value)}>
                  <option value="">Belum dipilih</option>
                  {packedOptions.map((a) => <option key={a.id} value={a.id}>{a.original_filename}</option>)}
                </select>
                <p className="mt-1 text-[10.5px] text-tki-muted">Versi terkompresi agar tur cepat dibuka pengunjung.</p>
              </div>
              <div>
                <label className={label}>Gambar Cahaya &amp; Bayangan (opsional)</label>
                <select className={input} value={lightAssetId} onChange={(e) => setLightAssetId(e.target.value)}>
                  <option value="">Kosongkan jika belum ada</option>
                  {textureOptions.map((a) => <option key={a.id} value={a.id}>{a.original_filename}</option>)}
                </select>
                <p className="mt-1 text-[10.5px] text-tki-muted">Membuat ruangan terlihat lebih nyata dan hangat.</p>
              </div>
              <div>
                <label className={label}>Gambar Versi HP (opsional)</label>
                <select className={input} value={mobileAssetId} onChange={(e) => setMobileAssetId(e.target.value)}>
                  <option value="">Kosongkan jika belum ada</option>
                  {textureOptions.map((a) => <option key={a.id} value={a.id}>{a.original_filename}</option>)}
                </select>
                <p className="mt-1 text-[10.5px] text-tki-muted">Resolusi lebih ringan khusus tampilan ponsel.</p>
              </div>
              <div className="sm:col-span-2">
                <label className={label}>Gambar Suasana Waktu (opsional)</label>
                <select className={input} value={moodAssetId} onChange={(e) => setMoodAssetId(e.target.value)}>
                  <option value="">Kosongkan jika belum ada</option>
                  {textureOptions.map((a) => <option key={a.id} value={a.id}>{a.original_filename}</option>)}
                </select>
                <p className="mt-1 text-[10.5px] text-tki-muted">Lapisan warna suasana pagi, sore, atau malam pada tur 3D.</p>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  [true, 'Publik', 'Langsung tampil di fitur Tur 3D website'],
                  [false, 'Draf', 'Disimpan di dashboard, belum tampil ke pengunjung'],
                ] as const
              ).map(([val, titleText, sub]) => (
                <button
                  key={titleText}
                  type="button"
                  onClick={() => setIsPublished(val)}
                  className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors duration-150 ${
                    isPublished === val
                      ? 'border-tki-ink bg-tki-ink text-white dark:border-white dark:bg-white dark:text-tki-ink'
                      : 'border-black/[0.08] bg-[#f1f5f9] dark:border-white/10 dark:bg-tki-elev-2'
                  }`}
                >
                  <p className="text-xs font-bold">{titleText}</p>
                  <p className="mt-0.5 text-[11px] opacity-75">{sub}</p>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-black/[0.08] bg-[#fafbfc] p-4 text-xs dark:border-white/10 dark:bg-tki-elev-2">
              <p className="text-[11px] font-medium text-tki-muted">Ringkasan Model 3D</p>
              <h4 className="mt-1.5 font-[family-name:var(--font-display)] text-base font-bold">{title}</h4>
              <p className="mt-1 text-tki-muted">
                {KIND_LABELS[kind]} · {format} · Lantai {floorLevel} · v{version}
                {clusterSlug ? ` · klaster ${clusterSlug}` : ''}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px]">
                <span>Model Utama: <strong>{findAssetName(meshAssetId)}</strong></span>
                <span>Versi Ringan: <strong>{findAssetName(packedAssetId)}</strong></span>
                <span>Cahaya: <strong>{findAssetName(lightAssetId)}</strong></span>
                <span>Suasana: <strong>{findAssetName(moodAssetId)}</strong></span>
              </div>
            </div>
          </div>
        )}
      </GuidedFlowModal>

      {/* Rooms Camera Pose Modal */}
      <AdminModal
        open={roomsModal !== null}
        title={roomsModal ? `Titik Kamera Ruangan · ${roomsModal.title}` : 'Titik Kamera Ruangan'}
        subtitle={roomsWalkableInfo ? 'Atur sudut pandang kamera saat pengunjung berpindah ruangan di tur 3D.' : 'Tambahkan posisi sudut pandang kamera ruangan untuk tur 3D.'}
        onClose={() => setRoomsModal(null)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={(e) => void saveRooms(e)} className="space-y-4">
          {roomsLoading ? (
            <p className="py-6 text-center text-xs text-tki-muted">Memuat pose ruangan...</p>
          ) : roomsLoadError ? (
            <p className="rounded-xl bg-rose-50 p-4 text-xs text-rose-700 dark:bg-rose-500/15 dark:text-rose-200">
              {roomsLoadError}. Simpan dinonaktifkan agar data lama tidak tertimpa kosong.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs text-tki-muted">Koordinat dalam satuan meter relatif model.</p>
                <button
                  type="button"
                  onClick={() =>
                    setRoomsDraft((prev) => [
                      ...prev,
                      { label: '', pose_x: '0', pose_y: '0', target_x: '0', target_y: '1', pitch: '0' },
                    ])
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black/10 bg-[#f1f5f9] px-3 py-1.5 text-[11px] font-semibold text-tki-ink dark:border-white/12 dark:bg-white/[0.08] dark:text-white"
                >
                  <Plus className="h-3 w-3" /> Tambah Ruangan
                </button>
              </div>
              {roomsDraft.length === 0 ? (
                <p className="rounded-xl bg-[#f1f5f9] p-6 text-center text-xs text-tki-muted dark:bg-white/[0.04]">
                  Belum ada pose ruangan.
                </p>
              ) : (
                <div className="space-y-3">
                  {roomsDraft.map((room, idx) => (
                    <div key={idx} className="rounded-xl border border-black/10 p-3 dark:border-white/10">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <input
                          value={room.label}
                          onChange={(e) =>
                            setRoomsDraft((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                            )
                          }
                          placeholder="Nama ruangan (mis. Ruang Tamu)"
                          className="flex-1 rounded-lg border border-black/12 bg-[#f1f5f9] px-3 py-1.5 text-xs outline-none dark:border-white/12 dark:bg-tki-elev-2"
                        />
                        <button type="button" onClick={() => setRoomsDraft((prev) => prev.filter((_, i) => i !== idx))} className="cursor-pointer rounded-lg bg-rose-50 p-1.5 text-rose-600" aria-label="Hapus ruangan">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-5 gap-2">
                        {(
                          [
                            ['pose_x', 'Pose X'],
                            ['pose_y', 'Pose Y'],
                            ['target_x', 'Target X'],
                            ['target_y', 'Target Y'],
                            ['pitch', 'Pitch'],
                          ] as const
                        ).map(([field, fieldLabel]) => (
                          <label key={field} className="text-[10px] font-semibold text-tki-muted">
                            {fieldLabel}
                            <input
                              value={room[field]}
                              onChange={(e) =>
                                setRoomsDraft((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, [field]: e.target.value } : item)),
                                )
                              }
                              className="mt-0.5 w-full rounded-lg border border-black/12 bg-[#f1f5f9] px-2 py-1 text-xs outline-none dark:border-white/12 dark:bg-tki-elev-2"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRoomsModal(null)} className="cursor-pointer rounded-lg border border-black/10 bg-white px-4 py-2 text-xs font-medium text-tki-ink dark:border-white/12 dark:bg-transparent dark:text-white">
              Batal
            </button>
            <button type="submit" disabled={Boolean(roomsLoadError) || roomsLoading} className="cursor-pointer rounded-lg bg-tki-ink px-5 py-2 text-xs font-semibold text-white disabled:opacity-45 dark:bg-white dark:text-tki-ink">
              Simpan Ruangan
            </button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
