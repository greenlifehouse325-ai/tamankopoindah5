import { ArrowDown, ArrowUp, Edit3, MapPin, Plus, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MediaThumb, PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { AssetPickerModal } from '../components/AssetPickerModal';
import { DraftStatusBar, SavedDraftCard } from '../components/DraftBanner';
import { GuidedFlowModal } from '../components/GuidedFlowModal';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, slugify } from '../lib/api';
import { clearDraft, loadDraft, useAutoSaveDraft } from '../lib/use-draft';
import type { FacilityRecord } from '../lib/types';

interface FacilityDraft {
  step: number;
  name: string;
  slug: string;
  fLabel: string;
  desc: string;
  image: string;
  imageAssetId: string | null;
  sortOrder: number;
  items: string[];
  published: boolean;
}

export function FacilitiesPage() {
  const { showToast, showTrashUndoToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card, input, label } = useAdminTheme();
  const canWrite = hasPermission('content:write');
  const canReadMedia = hasPermission('media:read');

  const [rows, setRows] = useState<FacilityRecord[]>([]);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(false);
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState<FacilityRecord | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [showSlug, setShowSlug] = useState(false);
  const [fLabel, setFLabel] = useState('');
  const [desc, setDesc] = useState('');
  const [image, setImage] = useState('');
  const [imageAssetId, setImageAssetId] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState(0);
  const [items, setItems] = useState<string[]>([]);
  const [newPoint, setNewPoint] = useState('');
  const [published, setPublished] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<{ savedAt: string; data: FacilityDraft } | null>(null);
  const [newDraftMeta, setNewDraftMeta] = useState<string | null>(() => loadDraft<FacilityDraft>('facility:new')?.savedAt ?? null);

  const draftScope = editing ? `facility:${editing.id}` : 'facility:new';
  const currentDraft = useMemo<FacilityDraft>(
    () => ({ step, name, slug, fLabel, desc, image, imageAssetId, sortOrder, items, published }),
    [step, name, slug, fLabel, desc, image, imageAssetId, sortOrder, items, published],
  );
  useAutoSaveDraft({
    enabled: modal && pendingDraft === null,
    scope: draftScope,
    data: currentDraft,
    hasContent: Boolean(name.trim() || desc.trim() || items.length > 0),
    onSaved: (iso) => {
      setDraftSavedAt(iso);
      if (!editing) setNewDraftMeta(iso);
    },
  });

  const applyDraft = (d: FacilityDraft) => {
    setStep(d.step ?? 0);
    setName(d.name ?? '');
    setSlug(d.slug ?? '');
    setFLabel(d.fLabel ?? 'Sekitar Kawasan');
    setDesc(d.desc ?? '');
    setImage(d.image || 'udara-127');
    setImageAssetId(d.imageAssetId ?? null);
    setSortOrder(d.sortOrder ?? 0);
    setItems(Array.isArray(d.items) ? d.items : []);
    setPublished(d.published ?? true);
  };

  const load = useCallback(async () => {
    try {
      setRows(await apiFetch<FacilityRecord[]>('/api/v1/admin/facilities'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat fasilitas.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (f) =>
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.label.toLowerCase().includes(q) ||
        f.slug.toLowerCase().includes(q),
    );
  }, [rows, search]);

  const openModal = (item: FacilityRecord | null, autoRestore = false) => {
    setEditing(item);
    setStep(0);
    setShowSlug(false);
    setName(item?.name ?? '');
    setSlug(item?.slug ?? '');
    setFLabel(item?.label ?? 'Sekitar Kawasan');
    setDesc(item?.description ?? '');
    setImage(item?.image ?? 'udara-127');
    setImageAssetId(item?.image_asset_id ?? null);
    setSortOrder(item?.sort_order ?? rows.length);
    setItems(item?.items ?? []);
    setNewPoint('');
    setPublished(item?.is_published ?? true);
    const saved = loadDraft<FacilityDraft>(item ? `facility:${item.id}` : 'facility:new');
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

  const addPoint = () => {
    const trimmed = newPoint.trim();
    if (!trimmed) return;
    setItems((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setNewPoint('');
  };

  const moveItem = (index: number, dir: -1 | 1) => {
    const next = index + dir;
    if (next < 0 || next >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(next, 0, moved);
      return copy;
    });
  };

  const save = async () => {
    setSaving(true);
    const body = {
      slug: slug.trim() || slugify(name),
      name: name.trim(),
      label: fLabel.trim(),
      description: desc.trim(),
      image: image.trim(),
      image_asset_id: imageAssetId,
      items: items.map((x) => x.trim()).filter(Boolean),
      sort_order: sortOrder,
      is_published: published,
    };
    try {
      if (editing) {
        await apiFetch(`/api/v1/admin/facilities/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) });
        showToast('Fasilitas diperbarui.');
      } else {
        await apiFetch('/api/v1/admin/facilities', { method: 'POST', body: JSON.stringify(body) });
        showToast('Fasilitas ditambahkan.');
      }
      clearDraft(draftScope);
      if (!editing) setNewDraftMeta(null);
      setPendingDraft(null);
      setDraftSavedAt(null);
      setModal(false);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan fasilitas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: FacilityRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title: `Hapus "${item.name}"?`,
      description: 'Yakin ingin menghapus fasilitas ini?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/facilities/${item.id}`, { method: 'DELETE' });
      showTrashUndoToast(`Fasilitas "${item.name}"`);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus.', 'error');
    }
  };

  const stepValid = step === 0 ? Boolean(name.trim() && fLabel.trim() && desc.trim()) : Boolean(image.trim());

  return (
    <div className="space-y-5">
      <PageHeader
        title="Fasilitas Kawasan"
        description="Kelola kategori fasilitas dan titik penting di sekitar Taman Kopo Indah."
        countLabel={`${rows.length} kategori`}
        actionLabel={canWrite ? 'Tambah Fasilitas' : undefined}
        onAction={canWrite ? () => openModal(null) : undefined}
      />

      <SearchFilterBar search={search} onSearchChange={setSearch} searchPlaceholder="Cari nama atau kategori fasilitas..." />

      {canWrite && newDraftMeta && (
        <SavedDraftCard
          label="fasilitas baru"
          savedAt={newDraftMeta}
          onResume={() => openModal(null, true)}
          onDiscard={() => {
            clearDraft('facility:new');
            setNewDraftMeta(null);
            showToast('Draf fasilitas dihapus.', 'info');
          }}
        />
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.length === 0 ? (
          <div className={`col-span-full rounded-2xl p-10 text-center text-xs text-tki-muted ${card}`}>
            Belum ada fasilitas yang cocok.
          </div>
        ) : (
          filtered.map((f) => (
            <div key={f.id} className={`flex flex-col justify-between overflow-hidden rounded-2xl ${card}`}>
              <div>
                <div className="relative h-40 w-full overflow-hidden border-b border-slate-100 dark:border-white/[0.06]">
                  <MediaThumb
                    src={f.image}
                    alt={`Foto fasilitas ${f.name}`}
                    className="h-full w-full"
                    fallbackIcon={<MapPin className="h-6 w-6 opacity-60" />}
                    fallbackText="Belum ada foto"
                  />
                  <div className="absolute top-3 right-3">
                    <StatusPill label={f.is_published ? 'Publik' : 'Draf'} tone={f.is_published ? 'green' : 'amber'} />
                  </div>
                </div>
                <div className="p-5 pb-3">
                  <h3 className="font-[family-name:var(--font-display)] text-lg font-bold">{f.name}</h3>
                  <p className="text-[11px] text-tki-muted">/{f.slug} · {f.label}</p>
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-tki-muted dark:text-zinc-300/75">{f.description}</p>
                </div>
              </div>
              {canWrite && (
                <div className="flex justify-end gap-2 border-t border-black/[0.06] px-5 py-3 dark:border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => openModal(f)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black/[0.08] bg-white px-3 py-1.5 text-[11px] font-semibold text-tki-ink hover:bg-[#f5f6f7] dark:border-white/10 dark:bg-white/[0.06] dark:text-white"
                  >
                    <Edit3 className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(f)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" /> Hapus
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <GuidedFlowModal
        open={modal}
        title={editing ? 'Edit Fasilitas' : 'Tambah Fasilitas Baru'}
        steps={[
          { title: 'Identitas', subtitle: 'Isi nama, label singkat, dan penjelasan kategori fasilitas.' },
          { title: 'Poin & Terbitkan', subtitle: 'Tambahkan daftar fasilitas lalu pilih status publikasi.' },
        ]}
        activeStep={step}
        onStepChange={setStep}
        onClose={() => setModal(false)}
        onSubmit={() => void save()}
        submitting={saving}
        submitLabel={editing ? 'Simpan Perubahan' : 'Simpan Fasilitas'}
        canProceed={stepValid}
        previewTitle="Pratinjau Kartu Fasilitas"
        preview={
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm dark:border-white/10 dark:bg-tki-surface">
            <MediaThumb
              src={image}
              alt={name || 'Foto fasilitas'}
              className="h-44 w-full"
              fallbackIcon={<MapPin className="h-6 w-6 opacity-60" />}
              fallbackText={image ? `Foto: ${image}` : 'Belum ada foto'}
            />
            <div className="space-y-2.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold text-tki-accent uppercase dark:text-tki-bright">
                  {fLabel.trim() || 'Label Kategori'}
                </span>
                <StatusPill label={published ? 'Publik' : 'Draf'} tone={published ? 'green' : 'amber'} />
              </div>
              <h4 className="font-[family-name:var(--font-display)] text-lg font-bold">
                {name.trim() || 'Nama Fasilitas'}
              </h4>
              <p className="text-xs leading-relaxed text-tki-muted dark:text-zinc-300/80">
                {desc.trim() || 'Deskripsi fasilitas akan tampil di sini.'}
              </p>
              {items.filter((x) => x.trim()).length > 0 && (
                <ul className="space-y-1 border-t border-black/[0.06] pt-2.5 text-[11.5px] text-[#334155] dark:border-white/[0.08] dark:text-zinc-300">
                  {items.filter((x) => x.trim()).map((pt, idx) => (
                    <li key={idx} className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-tki-accent dark:bg-tki-bright" />
                      {pt}
                    </li>
                  ))}
                </ul>
              )}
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
        {step === 0 ? (
          <div className="space-y-4">
            <div>
              <label className={label}>Nama Kategori Fasilitas</label>
              <input
                className={input}
                placeholder="Mis. Pendidikan, Kesehatan, atau Belanja"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!editing && !showSlug) setSlug(slugify(e.target.value));
                }}
              />
              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-tki-muted">
                <span>Alamat URL: <code className="font-mono">/{slug || slugify(name) || '...'}</code></span>
                <button
                  type="button"
                  onClick={() => setShowSlug((v) => !v)}
                  className="cursor-pointer font-medium text-tki-accent hover:underline dark:text-tki-bright"
                >
                  {showSlug ? 'Sembunyikan' : 'Ubah'}
                </button>
              </div>
              {showSlug && (
                <input className={input} value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="otomatis-dari-nama" />
              )}
            </div>

            <div>
              <label className={label}>Label Singkat</label>
              <input className={input} placeholder="Mis. Dekat Kawasan" value={fLabel} onChange={(e) => setFLabel(e.target.value)} />
            </div>

            <div>
              <label className={label}>Deskripsi</label>
              <textarea
                className={input}
                rows={4}
                placeholder="Jelaskan singkat fasilitas yang tersedia di kategori ini..."
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className={label}>Daftar Poin / Nama Tempat</label>
              <div className="mt-1.5 flex gap-2">
                <input
                  className="flex-1 rounded-lg border border-black/[0.12] bg-[#f1f5f9] px-3.5 py-2 text-xs outline-none focus:border-tki-ink/50 focus:bg-white dark:border-white/12 dark:bg-tki-elev-2 dark:text-white"
                  placeholder="Ketik lalu tekan Tambah (mis. RS Immanuel)"
                  value={newPoint}
                  onChange={(e) => setNewPoint(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addPoint();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={addPoint}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-tki-ink px-3.5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah
                </button>
              </div>
              {items.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  {items.map((pt, idx) => (
                    <div key={idx} className="flex items-center gap-2 rounded-lg border border-black/10 bg-[#f6f7f9] px-2.5 py-1.5 dark:border-white/12 dark:bg-tki-elev-2">
                      <input
                        value={pt}
                        onChange={(e) =>
                          setItems((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))
                        }
                        className="flex-1 bg-transparent text-xs outline-none"
                      />
                      <button type="button" disabled={idx === 0} onClick={() => moveItem(idx, -1)} className="cursor-pointer p-1 text-tki-muted disabled:opacity-30" aria-label="Naikkan">
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button type="button" disabled={idx === items.length - 1} onClick={() => moveItem(idx, 1)} className="cursor-pointer p-1 text-tki-muted disabled:opacity-30" aria-label="Turunkan">
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button type="button" onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))} className="cursor-pointer p-1 text-tki-muted hover:text-rose-600" aria-label="Hapus poin">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className={label}>Foto / Image Key</label>
                {canReadMedia && (
                  <button type="button" onClick={() => setPickerOpen(true)} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">
                    Pilih dari Foto &amp; File
                  </button>
                )}
              </div>
              <input className={input} placeholder="udara-127" value={image} onChange={(e) => setImage(e.target.value)} />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  [true, 'Publik', 'Langsung tampil di situs'],
                  [false, 'Draf', 'Simpan sementara dulu'],
                ] as const
              ).map(([val, titleText, sub]) => (
                <button
                  key={titleText}
                  type="button"
                  onClick={() => setPublished(val)}
                  className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors duration-150 ${
                    published === val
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

      <AssetPickerModal
        open={pickerOpen}
        allowedKinds={['image', 'hero']}
        selectedId={imageAssetId}
        onClose={() => setPickerOpen(false)}
        onSelect={(asset, url) => {
          setImage(url);
          setImageAssetId(asset.id);
        }}
      />
    </div>
  );
}
