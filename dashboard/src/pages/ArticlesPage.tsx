import { ArrowDown, ArrowUp, Edit3, Heading2, Newspaper, Plus, Redo2, RotateCcw, Text, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { AssetPickerModal } from '../components/AssetPickerModal';
import { DraftStatusBar, SavedDraftCard } from '../components/DraftBanner';
import { GuidedFlowModal } from '../components/GuidedFlowModal';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, slugify, todayWibDate } from '../lib/api';
import { clearDraft, loadDraft, useAutoSaveDraft } from '../lib/use-draft';
import type { ArticleBlock, ArticleDetail } from '../lib/types';

interface ArticleDraft {
  step: number;
  title: string;
  slug: string;
  date: string;
  category: string;
  image: string;
  imageAssetId: string | null;
  source: string;
  externalSourceUrl: string;
  focalPosition: string;
  editorialSlot: string;
  readingMinutes: string;
  excerpt: string;
  published: boolean;
  blocks: ArticleBlock[];
}

const CATEGORY_PRESETS = ['Kabar kawasan', 'Panduan hunian', 'Inspirasi'];

export function ArticlesPage() {
  const { showToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card, input, label } = useAdminTheme();
  const canWrite = hasPermission('content:write');
  const canReadMedia = hasPermission('media:read');

  const [rows, setRows] = useState<ArticleDetail[]>([]);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modal, setModal] = useState(false);
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState<ArticleDetail | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [showSlug, setShowSlug] = useState(false);
  const [date, setDate] = useState(() => todayWibDate());
  const [category, setCategory] = useState('Kabar kawasan');
  const [image, setImage] = useState('udara-127');
  const [imageAssetId, setImageAssetId] = useState<string | null>(null);
  const [source, setSource] = useState('');
  const [externalSourceUrl, setExternalSourceUrl] = useState('');
  const [focalPosition, setFocalPosition] = useState('');
  const [editorialSlot, setEditorialSlot] = useState('');
  const [readingMinutes, setReadingMinutes] = useState('1');
  const [excerpt, setExcerpt] = useState('');
  const [published, setPublished] = useState(true);
  const [blocks, setBlocks] = useState<ArticleBlock[]>([{ type: 'paragraph', text: '' }]);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<{ savedAt: string; data: ArticleDraft } | null>(null);
  const [newDraftMeta, setNewDraftMeta] = useState<string | null>(() => loadDraft<ArticleDraft>('article:new')?.savedAt ?? null);
  const [baseline, setBaseline] = useState<ArticleDraft | null>(null);
  const [history, setHistory] = useState<ArticleDraft[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const skipHistoryRef = useRef(false);

  const draftScope = editing ? `article:${editing.id}` : 'article:new';
  const currentDraft = useMemo<ArticleDraft>(
    () => ({
      step,
      title,
      slug,
      date,
      category,
      image,
      imageAssetId,
      source,
      externalSourceUrl,
      focalPosition,
      editorialSlot,
      readingMinutes,
      excerpt,
      published,
      blocks,
    }),
    [step, title, slug, date, category, image, imageAssetId, source, externalSourceUrl, focalPosition, editorialSlot, readingMinutes, excerpt, published, blocks],
  );
  const hasDraftContent = Boolean(title.trim() || excerpt.trim() || blocks.some((b) => b.text.trim()));

  useAutoSaveDraft({
    enabled: modal && pendingDraft === null,
    scope: draftScope,
    data: currentDraft,
    hasContent: hasDraftContent,
    onSaved: (iso) => {
      setDraftSavedAt(iso);
      if (!editing) setNewDraftMeta(iso);
    },
  });

  const applyDraft = (data: ArticleDraft, preserveStep = false) => {
    skipHistoryRef.current = true;
    if (!preserveStep) setStep(data.step ?? 0);
    setTitle(data.title ?? '');
    setSlug(data.slug ?? '');
    setDate(data.date || todayWibDate());
    setCategory(data.category || 'Kabar kawasan');
    setImage(data.image || 'udara-127');
    setImageAssetId(data.imageAssetId ?? null);
    setSource(data.source ?? '');
    setExternalSourceUrl(data.externalSourceUrl ?? '');
    setFocalPosition(data.focalPosition ?? '');
    setEditorialSlot(data.editorialSlot ?? '');
    setReadingMinutes(data.readingMinutes || '1');
    setExcerpt(data.excerpt ?? '');
    setPublished(data.published ?? true);
    setBlocks(data.blocks?.length ? data.blocks : [{ type: 'paragraph', text: '' }]);
  };

  const snapshotKey = (d: ArticleDraft) =>
    JSON.stringify({
      title: d.title,
      slug: d.slug,
      date: d.date,
      category: d.category,
      image: d.image,
      imageAssetId: d.imageAssetId,
      source: d.source,
      externalSourceUrl: d.externalSourceUrl,
      focalPosition: d.focalPosition,
      editorialSlot: d.editorialSlot,
      readingMinutes: d.readingMinutes,
      excerpt: d.excerpt,
      published: d.published,
      blocks: d.blocks,
    });

  // Record Undo/Redo history snapshots (debounced 350ms while user edits)
  useEffect(() => {
    if (!modal || !baseline) return;
    if (skipHistoryRef.current) {
      skipHistoryRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const last = sliced[sliced.length - 1];
        if (last && snapshotKey(last) === snapshotKey(currentDraft)) return prev;
        const next = [...sliced, currentDraft].slice(-40);
        setHistoryIdx(next.length - 1);
        return next;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [modal, baseline, currentDraft, historyIdx]);

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx >= 0 && historyIdx < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const nextIdx = historyIdx - 1;
    const snap = history[nextIdx];
    if (!snap) return;
    setHistoryIdx(nextIdx);
    applyDraft(snap, true);
  }, [canUndo, historyIdx, history]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const nextIdx = historyIdx + 1;
    const snap = history[nextIdx];
    if (!snap) return;
    setHistoryIdx(nextIdx);
    applyDraft(snap, true);
  }, [canRedo, historyIdx, history]);

  // Keyboard shortcuts: Ctrl+Y / Ctrl+Shift+Z for Redo, Ctrl+Z outside text inputs for Undo
  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const isTextField = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      } else if (key === 'z' && !e.shiftKey && !isTextField) {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, handleUndo, handleRedo]);

  const changedItems = useMemo(() => {
    if (!baseline) return [] as Array<{ id: string; label: string; step: number }>;
    const list: Array<{ id: string; label: string; step: number }> = [];
    if (title !== baseline.title) list.push({ id: 'title', label: 'Judul', step: 0 });
    if (slug !== baseline.slug) list.push({ id: 'slug', label: 'Alamat URL', step: 0 });
    if (category !== baseline.category) list.push({ id: 'category', label: 'Kategori', step: 0 });
    if (date !== baseline.date) list.push({ id: 'date', label: 'Tanggal', step: 0 });

    if (blocks.length !== baseline.blocks.length) {
      list.push({ id: 'blocks-len', label: `Isi (${blocks.length} blok)`, step: 1 });
    } else {
      blocks.forEach((b, idx) => {
        const orig = baseline.blocks[idx];
        if (!orig || b.type !== orig.type || b.text !== orig.text) {
          list.push({ id: `block-${idx}`, label: `Blok #${idx + 1}`, step: 1 });
        }
      });
    }

    if (excerpt !== baseline.excerpt) list.push({ id: 'excerpt', label: 'Ringkasan', step: 2 });
    if (image !== baseline.image || imageAssetId !== baseline.imageAssetId) {
      list.push({ id: 'image', label: 'Foto Sampul', step: 2 });
    }
    if (published !== baseline.published) list.push({ id: 'published', label: published ? 'Status: Publik' : 'Status: Draf', step: 2 });
    if (readingMinutes !== baseline.readingMinutes) list.push({ id: 'reading', label: 'Waktu Baca', step: 2 });
    if (
      source !== baseline.source ||
      externalSourceUrl !== baseline.externalSourceUrl ||
      focalPosition !== baseline.focalPosition ||
      editorialSlot !== baseline.editorialSlot
    ) {
      list.push({ id: 'meta', label: 'Info Tambahan', step: 2 });
    }
    return list;
  }, [baseline, title, slug, category, date, blocks, excerpt, image, imageAssetId, published, readingMinutes, source, externalSourceUrl, focalPosition, editorialSlot]);

  const load = useCallback(async () => {
    try {
      setRows(await apiFetch<ArticleDetail[]>('/api/v1/admin/articles'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat artikel.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(() => {
    const set = new Set<string>(CATEGORY_PRESETS);
    for (const r of rows) {
      if (r.category.trim()) set.add(r.category.trim());
    }
    return Array.from(set);
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((a) => {
      if (catFilter !== 'all' && a.category.toLowerCase() !== catFilter.toLowerCase()) return false;
      return !q || a.title.toLowerCase().includes(q) || a.category.toLowerCase().includes(q);
    });
  }, [rows, search, catFilter]);

  const estimatedMinutes = useMemo(() => {
    const words = blocks
      .map((b) => b.text.trim())
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length;
    return Math.max(1, Math.round(words / 180));
  }, [blocks]);

  const openModal = (a: ArticleDetail | null, autoRestore = false) => {
    setEditing(a);
    setStep(0);
    setShowSlug(false);
    setTitle(a?.title ?? '');
    setSlug(a?.slug ?? '');
    setDate(a?.date ?? todayWibDate());
    setCategory(a?.category ?? 'Kabar kawasan');
    setImage(a?.image ?? 'udara-127');
    setImageAssetId(a?.image_asset_id ?? null);
    setSource(a?.source ?? '');
    setExternalSourceUrl(a?.external_source_url ?? '');
    setFocalPosition(a?.focal_position ?? '');
    setEditorialSlot(a?.editorial_slot ?? '');
    setReadingMinutes(String(a?.readingMinutes ?? 1));
    setExcerpt(a?.excerpt ?? '');
    setPublished(a?.is_published ?? true);
    setBlocks(a?.blocks?.length ? a.blocks : [{ type: 'paragraph', text: '' }]);
    const initialSnap: ArticleDraft = {
      step: 0,
      title: a?.title ?? '',
      slug: a?.slug ?? '',
      date: a?.date ?? todayWibDate(),
      category: a?.category ?? 'Kabar kawasan',
      image: a?.image ?? 'udara-127',
      imageAssetId: a?.image_asset_id ?? null,
      source: a?.source ?? '',
      externalSourceUrl: a?.external_source_url ?? '',
      focalPosition: a?.focal_position ?? '',
      editorialSlot: a?.editorial_slot ?? '',
      readingMinutes: String(a?.readingMinutes ?? 1),
      excerpt: a?.excerpt ?? '',
      published: a?.is_published ?? true,
      blocks: a?.blocks?.length ? a.blocks : [{ type: 'paragraph', text: '' }],
    };
    setBaseline(initialSnap);
    setHistory([initialSnap]);
    setHistoryIdx(0);
    skipHistoryRef.current = true;
    const saved = loadDraft<ArticleDraft>(a ? `article:${a.id}` : 'article:new');
    if (saved && autoRestore) {
      applyDraft(saved.data);
      setHistory([initialSnap, saved.data]);
      setHistoryIdx(1);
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

  const moveBlock = (index: number, dir: -1 | 1) => {
    const next = index + dir;
    if (next < 0 || next >= blocks.length) return;
    setBlocks((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(next, 0, item);
      return copy;
    });
  };

  const save = async () => {
    const cleanBlocks = blocks.filter((b) => b.text.trim().length > 0);
    if (cleanBlocks.length === 0) {
      showToast('Tambahkan minimal satu blok isi artikel.', 'error');
      return;
    }
    const mins = Math.max(1, Number(readingMinutes) || estimatedMinutes);
    setSaving(true);
    const body = {
      slug: slug.trim() || slugify(title),
      title: title.trim(),
      date,
      category: category.trim(),
      image: image.trim(),
      image_asset_id: imageAssetId,
      excerpt: excerpt.trim(),
      source: source.trim() || null,
      external_source_url: externalSourceUrl.trim() || null,
      focal_position: focalPosition.trim() || null,
      editorial_slot: editorialSlot.trim() || null,
      reading_minutes: mins,
      is_published: published,
      blocks: cleanBlocks,
    };
    try {
      if (editing) {
        await apiFetch(`/api/v1/admin/articles/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) });
        showToast('Artikel diperbarui.');
      } else {
        await apiFetch('/api/v1/admin/articles', { method: 'POST', body: JSON.stringify(body) });
        showToast('Artikel baru ditambahkan.');
      }
      clearDraft(draftScope);
      if (!editing) setNewDraftMeta(null);
      setPendingDraft(null);
      setDraftSavedAt(null);
      setModal(false);
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan artikel.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (a: ArticleDetail) => {
    const ok = await confirmAction({
      badgeText: 'Hapus Artikel',
      title: `Hapus "${a.title}"?`,
      description: 'Artikel beserta seluruh blok paragraf akan dihapus.',
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/articles/${a.id}`, { method: 'DELETE' });
      showToast('Artikel dihapus.');
      await load();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus.', 'error');
    }
  };

  const nonEmptyBlocks = blocks.filter((b) => b.text.trim().length > 0).length;
  const canProceed =
    step === 0
      ? Boolean(title.trim() && category.trim() && date)
      : step === 1
        ? nonEmptyBlocks > 0
        : Boolean(excerpt.trim() && image.trim());

  return (
    <div className="space-y-5">
      <PageHeader
        title="Berita & Artikel"
        description="Editor berbasis blok terstruktur (paragraf & subjudul) dengan kategori yang sesuai website."
        countLabel={`${rows.length} artikel`}
        actionLabel={canWrite ? 'Tulis Artikel' : undefined}
        onAction={canWrite ? () => openModal(null) : undefined}
      />

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari judul atau kategori..."
        activeTab={catFilter}
        onTabChange={setCatFilter}
        tabs={[{ key: 'all', label: 'Semua' }, ...categories.slice(0, 5).map((c) => ({ key: c, label: c }))]}
      />

      {canWrite && newDraftMeta && (
        <SavedDraftCard
          label="artikel baru"
          savedAt={newDraftMeta}
          onResume={() => openModal(null, true)}
          onDiscard={() => {
            clearDraft('article:new');
            setNewDraftMeta(null);
            showToast('Draf artikel dihapus.', 'info');
          }}
        />
      )}

      <div className={`divide-y divide-black/[0.06] overflow-hidden rounded-2xl dark:divide-white/[0.06] ${card}`}>
        {filtered.length === 0 ? (
          <p className="p-10 text-center text-xs text-[#5b646f]">Belum ada artikel yang cocok.</p>
        ) : (
          filtered.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 p-5 transition-colors duration-100 hover:bg-[#f1efe9]/60 dark:hover:bg-white/[0.02]">
              <div className="flex min-w-0 items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#edeae2] text-[#1d242c] dark:bg-white/[0.08] dark:text-white">
                  <Newspaper className="h-4 w-4 text-[#1b7f52] dark:text-[#34d399]" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-bold">{a.title}</h3>
                    <StatusPill label={a.category} tone="green" />
                    <StatusPill label={a.is_published ? 'Publik' : 'Draf'} tone={a.is_published ? 'neutral' : 'amber'} />
                    {a.editorial_slot && <StatusPill label={`Slot: ${a.editorial_slot}`} tone="amber" />}
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-[#5b646f]">
                    {a.date} · {a.readingMinutes} mnt baca · {a.blocks.length} blok
                  </p>
                </div>
              </div>
              {canWrite && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openModal(a)}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-black/[0.08] bg-white text-[#1d242c] hover:bg-[#f5f6f7] dark:border-white/10 dark:bg-white/[0.06] dark:text-white"
                    aria-label="Edit artikel"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(a)}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                    aria-label="Hapus artikel"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <GuidedFlowModal
        open={modal}
        title={editing ? 'Edit Artikel' : 'Tulis Artikel Baru'}
        steps={[
          { title: 'Judul', subtitle: 'Tentukan judul, kategori, dan tanggal tayang (WIB).' },
          { title: 'Isi Artikel', subtitle: 'Susun paragraf dan subjudul dengan mudah.' },
          { title: 'Terbitkan', subtitle: 'Lengkapi ringkasan, foto sampul, dan informasi tambahan.' },
        ]}
        activeStep={step}
        onStepChange={setStep}
        onClose={() => setModal(false)}
        onSubmit={() => void save()}
        submitting={saving}
        submitLabel={editing ? 'Simpan Artikel' : published ? 'Terbitkan Artikel' : 'Simpan Draf'}
        canProceed={canProceed}
        previewTitle="Pratinjau Artikel"
        preview={
          <article className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm dark:border-white/10 dark:bg-[#181b20]">
            {(image.startsWith('http') || image.startsWith('/')) ? (
              <img src={image} alt={title || 'Sampul artikel'} className="h-44 w-full object-cover" />
            ) : (
              <div className="flex h-36 w-full flex-col items-center justify-center gap-1 bg-[#eae7df] text-[#5b646f] dark:bg-white/[0.06] dark:text-zinc-400">
                <Newspaper className="h-6 w-6 opacity-60" />
                <span className="text-[11px]">{image ? `Foto bawaan: ${image}` : 'Belum ada foto sampul'}</span>
              </div>
            )}
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                <span className="rounded-full bg-[#e6f4ed] px-2.5 py-0.5 font-semibold text-[#16603f] dark:bg-[#34d399]/15 dark:text-[#34d399]">
                  {category.trim() || 'Kategori'}
                </span>
                <span className="text-[#5b646f] dark:text-zinc-400">
                  {date || todayWibDate()} · {readingMinutes || estimatedMinutes} mnt baca
                </span>
                <span className="rounded-full bg-[#faefe6] px-2 py-0.5 font-semibold text-[#9a5226] dark:bg-[#e39a62]/15 dark:text-[#e39a62]">
                  {published ? 'Publik' : 'Draf'}
                </span>
              </div>
              <h4 className="font-[family-name:var(--font-display)] text-base leading-snug font-bold">
                {title.trim() || 'Judul artikel akan tampil di sini'}
                {baseline && title !== baseline.title && (
                  <span className="ml-2 inline-block rounded-full bg-[#faefe6] px-2 py-0.5 align-middle text-[9.5px] font-semibold text-[#9a5226] dark:bg-[#e39a62]/20 dark:text-[#f1b687]">
                    diubah
                  </span>
                )}
              </h4>
              {excerpt.trim() && (
                <p className="text-xs leading-relaxed text-[#5b646f] dark:text-zinc-300/80">{excerpt}</p>
              )}
              <div className="space-y-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
                {blocks.filter((b) => b.text.trim()).length === 0 ? (
                  <p className="text-[11px] italic text-[#5b646f]">Isi paragraf dan subjudul akan muncul langsung saat Anda mengetik.</p>
                ) : (
                  blocks
                    .filter((b) => b.text.trim())
                    .map((b, i) =>
                      b.type === 'heading' ? (
                        <h5 key={i} className="pt-1 text-xs font-bold text-[#1d242c] dark:text-white">
                          {b.text}
                        </h5>
                      ) : (
                        <p key={i} className="text-[11.5px] leading-relaxed text-[#334155] dark:text-zinc-300">
                          {b.text}
                        </p>
                      ),
                    )
                )}
              </div>
            </div>
          </article>
        }
      >
        <DraftStatusBar
          savedAt={draftSavedAt}
          pendingRestoreAt={pendingDraft?.savedAt ?? null}
          onRestore={() => {
            if (!pendingDraft) return;
            applyDraft(pendingDraft.data);
            setHistory((prev) => {
              const base = baseline ? [baseline] : prev.slice(0, 1);
              return [...base, pendingDraft.data];
            });
            setHistoryIdx(1);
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

        {/* Undo / Redo & Quick-Jump Shortcut untuk Bagian yang Sudah Diubah */}
        <div className="mb-4 rounded-xl border border-black/[0.08] bg-[#fafbfc] p-3 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!canUndo}
                onClick={handleUndo}
                title="Batalkan perubahan terakhir (Ctrl+Z)"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1d242c] hover:bg-[#f1efe9] disabled:opacity-35 dark:border-white/15 dark:bg-[#1c1f24] dark:text-white"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={handleRedo}
                title="Ulangi perubahan yang dibatalkan (Ctrl+Y)"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1d242c] hover:bg-[#f1efe9] disabled:opacity-35 dark:border-white/15 dark:bg-[#1c1f24] dark:text-white"
              >
                <Redo2 className="h-3.5 w-3.5" />
                Redo
              </button>
              <span className="ml-1 text-[10.5px] tabular-nums text-[#5b646f] dark:text-zinc-400">
                Riwayat {Math.max(1, historyIdx + 1)}/{Math.max(1, history.length)}
              </span>
            </div>

            {changedItems.length > 0 && baseline && (
              <button
                type="button"
                onClick={() => {
                  applyDraft(baseline, true);
                  setHistory((prev) => [...prev.slice(0, historyIdx + 1), baseline].slice(-40));
                  setHistoryIdx((i) => Math.min(39, i + 1));
                  showToast('Semua perubahan dikembalikan ke versi awal.', 'info');
                }}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#9a5226] hover:underline dark:text-[#f1b687]"
              >
                <RotateCcw className="h-3 w-3" />
                Kembalikan Semua
              </button>
            )}
          </div>

          {changedItems.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
              <span className="text-[10.5px] font-semibold text-[#5b646f] dark:text-zinc-400">
                Diubah ({changedItems.length}) · klik untuk langsung buka:
              </span>
              {changedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.step)}
                  className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold transition ${
                    step === item.step
                      ? 'bg-[#1b7f52] text-white dark:bg-[#34d399] dark:text-[#111316]'
                      : 'bg-[#e6f4ed] text-[#16603f] hover:bg-[#d2ebd9] dark:bg-[#34d399]/15 dark:text-[#34d399]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {step === 0 && (
          <div className="space-y-4">
            <div>
              <label className={label}>Judul Artikel</label>
              <input
                className={input}
                placeholder="Mis. Taman Bermain Baru di Gardenville"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!editing && !showSlug) setSlug(slugify(e.target.value));
                }}
              />
              <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#5b646f]">
                <span>Alamat URL: <code className="font-mono">/{slug || slugify(title) || '...'}</code></span>
                <button
                  type="button"
                  onClick={() => setShowSlug((v) => !v)}
                  className="cursor-pointer font-medium text-[#1b7f52] hover:underline dark:text-[#34d399]"
                >
                  {showSlug ? 'Tutup' : 'Ubah'}
                </button>
              </div>
              {showSlug && <input className={input} value={slug} onChange={(e) => setSlug(e.target.value)} />}
            </div>

            <div>
              <label className={label}>Kategori</label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CATEGORY_PRESETS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`cursor-pointer rounded-full border px-3.5 py-1 text-xs font-medium transition-colors duration-150 ${
                      category === cat
                        ? 'border-[#1d242c] bg-[#1d242c] text-white dark:border-white dark:bg-white dark:text-[#1d242c]'
                        : 'border-black/10 bg-[#f1efe9] text-[#334155] dark:border-white/12 dark:bg-[#1c1f24] dark:text-zinc-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <input
                className={input}
                placeholder="Atau ketik kategori khusus..."
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label}>Tanggal Publikasi (WIB)</label>
                <input className={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className={label}>Waktu Baca (menit)</label>
                  <button
                    type="button"
                    onClick={() => setReadingMinutes(String(estimatedMinutes))}
                    className="cursor-pointer text-[11px] font-semibold text-[#1b7f52] hover:underline dark:text-[#34d399]"
                  >
                    Hitung otomatis (±{estimatedMinutes})
                  </button>
                </div>
                <input className={input} type="number" min="1" max="120" value={readingMinutes} onChange={(e) => setReadingMinutes(e.target.value)} />
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[#5b646f]">
                {nonEmptyBlocks} blok terisi · estimasi ±{estimatedMinutes} mnt baca
              </p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setBlocks((prev) => [...prev, { type: 'paragraph', text: '' }])}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1d242c] hover:bg-[#f5f6f7] dark:border-white/12 dark:bg-white/[0.08] dark:text-white"
                >
                  <Plus className="h-3 w-3" /> Paragraf
                </button>
                <button
                  type="button"
                  onClick={() => setBlocks((prev) => [...prev, { type: 'heading', text: '' }])}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#1d242c] hover:bg-[#f5f6f7] dark:border-white/12 dark:bg-white/[0.08] dark:text-white"
                >
                  <Plus className="h-3 w-3" /> Subjudul
                </button>
              </div>
            </div>

            {blocks.map((blk, i) => (
              <div key={i} className="rounded-xl border border-black/[0.08] bg-[#fafbfc] p-3 dark:border-white/10 dark:bg-[#1c1f24]">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5b646f]">
                    {blk.type === 'heading' ? <Heading2 className="h-3.5 w-3.5" /> : <Text className="h-3.5 w-3.5" />}
                    {blk.type === 'heading' ? 'Subjudul' : 'Paragraf'} #{i + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button type="button" disabled={i === 0} onClick={() => moveBlock(i, -1)} className="cursor-pointer rounded-md p-1 text-[#5b646f] hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10" title="Naikkan">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" disabled={i === blocks.length - 1} onClick={() => moveBlock(i, 1)} className="cursor-pointer rounded-md p-1 text-[#5b646f] hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10" title="Turunkan">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {blocks.length > 1 && (
                      <button type="button" onClick={() => setBlocks((prev) => prev.filter((_, idx) => idx !== i))} className="cursor-pointer rounded-md p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15" title="Hapus blok">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  rows={blk.type === 'heading' ? 1 : 3}
                  value={blk.text}
                  onChange={(e) =>
                    setBlocks((prev) => prev.map((item, idx) => (idx === i ? { ...item, text: e.target.value } : item)))
                  }
                  placeholder={blk.type === 'heading' ? 'Tulis subjudul...' : 'Tulis isi paragraf...'}
                  className="w-full rounded-lg border border-black/[0.08] bg-white px-3 py-2 text-xs outline-none focus:border-[#1d242c]/40 dark:border-white/10 dark:bg-[#141619] dark:text-white"
                />
              </div>
            ))}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label className={label}>Ringkasan Singkat (tampil di daftar berita)</label>
              <textarea
                className={input}
                rows={3}
                placeholder="1 sampai 2 kalimat menarik untuk menjelaskan isi artikel..."
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className={label}>Foto Sampul (Key / URL)</label>
                {canReadMedia && (
                  <button type="button" onClick={() => setPickerOpen(true)} className="cursor-pointer text-[11px] font-semibold text-[#1b7f52] hover:underline dark:text-[#34d399]">
                    Pilih dari Foto &amp; File
                  </button>
                )}
              </div>
              <input className={input} value={image} onChange={(e) => setImage(e.target.value)} placeholder="udara-127" />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={label}>Sumber Teks (opsional)</label><input className={input} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Taman Kopo Indah" /></div>
              <div><label className={label}>Tautan Sumber Luar (opsional)</label><input className={input} value={externalSourceUrl} onChange={(e) => setExternalSourceUrl(e.target.value)} placeholder="https://..." /></div>
              <div><label className={label}>Fokus Crop Foto (opsional)</label><input className={input} value={focalPosition} onChange={(e) => setFocalPosition(e.target.value)} placeholder="50% 35%" /></div>
              <div>
                <label className={label}>Slot Sorotan (opsional)</label>
                <select className={input} value={editorialSlot} onChange={(e) => setEditorialSlot(e.target.value)}>
                  <option value="">Otomatis (urut tanggal terbaru)</option>
                  <option value="featured_1">Sorotan Utama 1</option>
                  <option value="featured_2">Sorotan Utama 2</option>
                  <option value="featured_3">Sorotan Utama 3</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  [true, 'Publik', 'Tampil di halaman berita'],
                  [false, 'Draf', 'Simpan dulu tanpa tayang'],
                ] as const
              ).map(([val, titleText, sub]) => (
                <button
                  key={titleText}
                  type="button"
                  onClick={() => setPublished(val)}
                  className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors duration-150 ${
                    published === val
                      ? 'border-[#1d242c] bg-[#1d242c] text-white dark:border-white dark:bg-white dark:text-[#1d242c]'
                      : 'border-black/[0.08] bg-[#f1efe9] dark:border-white/10 dark:bg-[#1c1f24]'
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
