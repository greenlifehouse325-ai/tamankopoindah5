import { Edit3, ExternalLink, Eye, FileText, Film, Play, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AdminModal } from '../components/AdminModal';
import { MediaThumb, PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { AssetPickerModal } from '../components/AssetPickerModal';
import { DraftStatusBar } from '../components/DraftBanner';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, formatBytes, slugify } from '../lib/api';
import { resolveMediaThumb } from '../lib/media-ref';
import { clearDraft, loadDraft, useAutoSaveDraft } from '../lib/use-draft';
import type { BrochureRecord, FaqRecord, VideoRecord } from '../lib/types';

type TabKey = 'brochures' | 'videos' | 'faqs';

export function ResourcesPage() {
  const { showToast, showTrashUndoToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card, input, label } = useAdminTheme();
  const canWrite = hasPermission('content:write');
  const canReadMedia = hasPermission('media:read');

  const [tab, setTab] = useState<TabKey>(() => {
    try {
      const saved = window.sessionStorage.getItem('tki_resources_tab');
      if (saved === 'brochures' || saved === 'videos' || saved === 'faqs') {
        window.sessionStorage.removeItem('tki_resources_tab');
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'brochures';
  });
  const [brochures, setBrochures] = useState<BrochureRecord[]>([]);
  const [videos, setVideos] = useState<VideoRecord[]>([]);
  const [faqs, setFaqs] = useState<FaqRecord[]>([]);
  const [search, setSearch] = useState('');

  // Brochure modal
  const [bModal, setBModal] = useState(false);
  const [bId, setBId] = useState<string | null>(null);
  const [bTitle, setBTitle] = useState('');
  const [bSlug, setBSlug] = useState('');
  const [bCluster, setBCluster] = useState('');
  const [bSub, setBSub] = useState('');
  const [bPath, setBPath] = useState('');
  const [bAssetId, setBAssetId] = useState<string | null>(null);
  const [bCoverPath, setBCoverPath] = useState('');
  const [bCoverAssetId, setBCoverAssetId] = useState<string | null>(null);
  const [bPages, setBPages] = useState('1');
  const [bSize, setBSize] = useState('');
  const [bEdition, setBEdition] = useState<'main' | 'print' | 'map'>('main');
  const [bSort, setBSort] = useState('0');
  const [bPub, setBPub] = useState(true);

  // Video modal
  const [vModal, setVModal] = useState(false);
  const [vId, setVId] = useState<string | null>(null);
  const [vTitle, setVTitle] = useState('');
  const [vSlug, setVSlug] = useState('');
  const [vDuration, setVDuration] = useState('00:30');
  const [vPoster, setVPoster] = useState('');
  const [vPath, setVPath] = useState('');
  const [vPosterId, setVPosterId] = useState<string | null>(null);
  const [vVideoId, setVVideoId] = useState<string | null>(null);
  const [vSort, setVSort] = useState('0');
  const [vPub, setVPub] = useState(true);

  // FAQ modal
  const [fModal, setFModal] = useState(false);
  const [fId, setFId] = useState<string | null>(null);
  const [fQuestion, setFQuestion] = useState('');
  const [fAnswer, setFAnswer] = useState('');
  const [fLinkLabel, setFLinkLabel] = useState('');
  const [fLinkHref, setFLinkHref] = useState('');
  const [fSort, setFSort] = useState('0');
  const [fPub, setFPub] = useState(true);

  const [picker, setPicker] = useState<null | 'brochure' | 'brochure-cover' | 'poster' | 'video'>(null);
  const [previewBrochure, setPreviewBrochure] = useState<BrochureRecord | null>(null);
  const [playingVideo, setPlayingVideo] = useState<VideoRecord | null>(null);
  const [previewFaq, setPreviewFaq] = useState<FaqRecord | null>(null);

  const [bDraftAt, setBDraftAt] = useState<string | null>(null);
  const [bPending, setBPending] = useState<{ savedAt: string; data: { title: string; slug: string; cluster: string; sub: string; path: string; assetId: string | null; coverPath?: string; coverAssetId?: string | null; pages: string; size: string; edition: 'main' | 'print' | 'map'; sort: string; pub: boolean } } | null>(null);
  const [vDraftAt, setVDraftAt] = useState<string | null>(null);
  const [vPending, setVPending] = useState<{ savedAt: string; data: { title: string; slug: string; duration: string; poster: string; path: string; posterId: string | null; videoId: string | null; sort: string; pub: boolean } } | null>(null);
  const [fDraftAt, setFDraftAt] = useState<string | null>(null);
  const [fPending, setFPending] = useState<{ savedAt: string; data: { question: string; answer: string; linkLabel: string; linkHref: string; sort: string; pub: boolean } } | null>(null);

  const bScope = `brochure:${bId ?? 'new'}`;
  const bDraft = useMemo(() => ({ title: bTitle, slug: bSlug, cluster: bCluster, sub: bSub, path: bPath, assetId: bAssetId, coverPath: bCoverPath, coverAssetId: bCoverAssetId, pages: bPages, size: bSize, edition: bEdition, sort: bSort, pub: bPub }), [bTitle, bSlug, bCluster, bSub, bPath, bAssetId, bCoverPath, bCoverAssetId, bPages, bSize, bEdition, bSort, bPub]);
  useAutoSaveDraft({ enabled: bModal && bPending === null, scope: bScope, data: bDraft, hasContent: Boolean(bTitle.trim() || bPath.trim() || bCoverPath.trim()), onSaved: setBDraftAt });

  const vScope = `video:${vId ?? 'new'}`;
  const vDraft = useMemo(() => ({ title: vTitle, slug: vSlug, duration: vDuration, poster: vPoster, path: vPath, posterId: vPosterId, videoId: vVideoId, sort: vSort, pub: vPub }), [vTitle, vSlug, vDuration, vPoster, vPath, vPosterId, vVideoId, vSort, vPub]);
  useAutoSaveDraft({ enabled: vModal && vPending === null, scope: vScope, data: vDraft, hasContent: Boolean(vTitle.trim() || vPath.trim()), onSaved: setVDraftAt });

  const fScope = `faq:${fId ?? 'new'}`;
  const fDraft = useMemo(() => ({ question: fQuestion, answer: fAnswer, linkLabel: fLinkLabel, linkHref: fLinkHref, sort: fSort, pub: fPub }), [fQuestion, fAnswer, fLinkLabel, fLinkHref, fSort, fPub]);
  useAutoSaveDraft({ enabled: fModal && fPending === null, scope: fScope, data: fDraft, hasContent: Boolean(fQuestion.trim() || fAnswer.trim()), onSaved: setFDraftAt });

  const loadAll = useCallback(async () => {
    try {
      const [b, v, f] = await Promise.all([
        apiFetch<BrochureRecord[]>('/api/v1/admin/brochures'),
        apiFetch<VideoRecord[]>('/api/v1/admin/videos'),
        apiFetch<FaqRecord[]>('/api/v1/admin/faqs'),
      ]);
      setBrochures(b);
      setVideos(v);
      setFaqs(f);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat pustaka konten.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openBrochure = (item: BrochureRecord | null) => {
    setBId(item?.id ?? null);
    setBTitle(item?.title ?? '');
    setBSlug(item?.slug ?? '');
    setBCluster(item?.cluster_slug ?? '');
    setBSub(item?.subtitle ?? '');
    setBPath(item?.file_path ?? '');
    setBAssetId(item?.asset_id ?? null);
    setBCoverPath(item?.cover_path ?? '');
    setBCoverAssetId(item?.cover_asset_id ?? null);
    setBPages(String(item?.pages ?? 1));
    setBSize(item?.size_label ?? '1,0 MB');
    setBEdition(item?.edition ?? 'main');
    setBSort(String(item?.sort_order ?? brochures.length));
    setBPub(item?.is_published ?? true);
    setBPending(loadDraft(`brochure:${item?.id ?? 'new'}`));
    setBDraftAt(null);
    setBModal(true);
  };

  const saveBrochure = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/brochures', {
        method: 'POST',
        body: JSON.stringify({
          id: bId,
          slug: bSlug.trim() || slugify(bTitle),
          cluster_slug: bCluster.trim() || null,
          title: bTitle.trim(),
          subtitle: bSub.trim() || null,
          file_path: bPath.trim(),
          asset_id: bAssetId,
          cover_path: bCoverPath.trim() || null,
          cover_asset_id: bCoverAssetId,
          pages: Math.max(1, Number(bPages) || 1),
          size_label: bSize.trim() || '1,0 MB',
          edition: bEdition,
          sort_order: Number(bSort) || 0,
          is_published: bPub,
        }),
      });
      clearDraft(bScope); setBPending(null); setBDraftAt(null);
      showToast('Brosur tersimpan.');
      setBModal(false);
      await loadAll();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan brosur.', 'error');
    }
  };

  const deleteBrochure = async (item: BrochureRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title: `Hapus "${item.title}"?`,
      description: 'Yakin ingin menghapus brosur ini?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/brochures/${item.id}`, { method: 'DELETE' });
      showTrashUndoToast(`Brosur "${item.title}"`);
      await loadAll();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus brosur.', 'error');
    }
  };

  const openVideo = (item: VideoRecord | null) => {
    setVId(item?.id ?? null);
    setVTitle(item?.title ?? '');
    setVSlug(item?.slug ?? '');
    setVDuration(item?.duration ?? '00:30');
    setVPoster(item?.poster_path ?? '');
    setVPath(item?.video_path ?? '');
    setVPosterId(item?.poster_asset_id ?? null);
    setVVideoId(item?.video_asset_id ?? null);
    setVSort(String(item?.sort_order ?? videos.length));
    setVPub(item?.is_published ?? true);
    setVPending(loadDraft(`video:${item?.id ?? 'new'}`));
    setVDraftAt(null);
    setVModal(true);
  };

  const saveVideo = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/videos', {
        method: 'POST',
        body: JSON.stringify({
          id: vId,
          slug: vSlug.trim() || slugify(vTitle),
          title: vTitle.trim(),
          duration: vDuration.trim() || '00:30',
          poster_path: vPoster.trim(),
          video_path: vPath.trim(),
          poster_asset_id: vPosterId,
          video_asset_id: vVideoId,
          sort_order: Number(vSort) || 0,
          is_published: vPub,
        }),
      });
      clearDraft(vScope); setVPending(null); setVDraftAt(null);
      showToast('Video tersimpan.');
      setVModal(false);
      await loadAll();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan video.', 'error');
    }
  };

  const deleteVideo = async (item: VideoRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title: `Hapus "${item.title}"?`,
      description: 'Yakin ingin menghapus video ini?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/videos/${item.id}`, { method: 'DELETE' });
      showTrashUndoToast(`Video "${item.title}"`);
      await loadAll();
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus video.', 'error');
    }
  };

  const openFaq = (item: FaqRecord | null) => {
    setFId(item?.id ?? null);
    setFQuestion(item?.question ?? '');
    setFAnswer(item?.answer ?? '');
    setFLinkLabel(item?.link_label ?? '');
    setFLinkHref(item?.link_href ?? '');
    setFSort(String(item?.sort_order ?? faqs.length));
    setFPub(item?.is_published ?? true);
    setFPending(loadDraft(`faq:${item?.id ?? 'new'}`));
    setFDraftAt(null);
    setFModal(true);
  };

  const saveFaq = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/faqs', {
        method: 'POST',
        body: JSON.stringify({
          id: fId,
          question: fQuestion.trim(),
          answer: fAnswer.trim(),
          link_label: fLinkLabel.trim() || null,
          link_href: fLinkHref.trim() || null,
          sort_order: Number(fSort) || 0,
          is_published: fPub,
        }),
      });
      clearDraft(fScope); setFPending(null); setFDraftAt(null);
      showToast('Tanya jawab tersimpan.');
      setFModal(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan tanya jawab.', 'error');
    }
  };

  const deleteFaq = async (item: FaqRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title: 'Hapus pertanyaan ini?',
      description: 'Yakin ingin menghapus FAQ ini?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/faqs/${item.id}`, { method: 'DELETE' });
      showTrashUndoToast('Tanya jawab (FAQ)');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus.', 'error');
    }
  };

  const q = search.trim().toLowerCase();
  const actionLabel =
    !canWrite
      ? undefined
      : tab === 'brochures'
        ? 'Tambah Brosur'
        : tab === 'videos'
          ? 'Tambah Video'
          : 'Tambah Tanya Jawab';

  const onAction = () => {
    if (tab === 'brochures') openBrochure(null);
    else if (tab === 'videos') openVideo(null);
    else openFaq(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Brosur, Video & FAQ"
        description="Atur dokumen brosur PDF, video kawasan, serta daftar tanya jawab halaman utama."
        countLabel={
          tab === 'brochures'
            ? `${brochures.length} brosur`
            : tab === 'videos'
              ? `${videos.length} video`
              : `${faqs.length} FAQ`
        }
        actionLabel={actionLabel}
        onAction={canWrite ? onAction : undefined}
      />

      <SearchFilterBar
        activeTab={tab}
        onTabChange={(k) => setTab(k as TabKey)}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari judul atau pertanyaan..."
        tabs={[
          { key: 'brochures', label: 'Brosur PDF' },
          { key: 'videos', label: 'Video' },
          { key: 'faqs', label: 'Tanya Jawab' },
        ]}
      />

      {tab === 'brochures' && (
        <div className={`divide-y divide-black/[0.06] overflow-hidden rounded-2xl dark:divide-white/[0.06] ${card}`}>
          {brochures.filter((b) => !q || b.title.toLowerCase().includes(q)).map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => setPreviewBrochure(b)}
                  title="Lihat pratinjau PDF"
                  className="group relative h-14 w-12 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200/80 dark:border-white/15"
                >
                  <MediaThumb
                    src={b.cover_path || `/images/brosur/${b.slug.replace(/-ringkas$|-lipat$/, '')}.webp`}
                    alt={`Sampul ${b.title}`}
                    className="h-full w-full transition group-hover:scale-105"
                    fallbackIcon={<FileText className="h-5 w-5 text-[#3f6b4b]" />}
                  />
                </button>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold">{b.title}</h3>
                    <StatusPill label={b.edition === 'main' ? 'Utama' : b.edition === 'print' ? 'Cetak' : 'Peta'} tone="neutral" />
                    <StatusPill label={b.is_published ? 'Publik' : 'Draf'} tone={b.is_published ? 'green' : 'amber'} />
                  </div>
                  <p className="mt-0.5 text-xs text-tki-muted">
                    {b.pages} hlm · {b.size_label} · {b.file_path}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewBrochure(b)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-tki-rule bg-tki-tint px-3 text-xs font-semibold text-tki-accent hover:bg-tki-soft-hover dark:border-tki-bright/25 dark:bg-tki-bright/15 dark:text-tki-bright"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Lihat PDF
                </button>
                {canWrite && (
                  <>
                    <button type="button" onClick={() => openBrochure(b)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-black/[0.08] bg-white text-tki-ink dark:border-white/10 dark:bg-white/[0.06] dark:text-white" aria-label="Edit brosur">
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => void deleteBrochure(b)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300" aria-label="Hapus brosur">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'videos' && (
        <div className={`divide-y divide-black/[0.06] overflow-hidden rounded-2xl dark:divide-white/[0.06] ${card}`}>
          {videos.filter((v) => !q || v.title.toLowerCase().includes(q)).map((v) => (
            <div key={v.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => setPlayingVideo(v)}
                  title="Putar video"
                  className="group relative h-14 w-24 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200/80 bg-tki-ink dark:border-white/15"
                >
                  <MediaThumb
                    src={v.poster_path}
                    alt={`Poster ${v.title}`}
                    className="h-full w-full transition group-hover:scale-105 group-hover:opacity-80"
                    fallbackIcon={<Film className="h-5 w-5 text-white/70" />}
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/40">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-tki-ink shadow">
                      <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                    </span>
                  </span>
                  <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 text-[9.5px] font-bold text-white">
                    {v.duration}
                  </span>
                </button>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold">{v.title}</h3>
                    <StatusPill label={v.duration} tone="neutral" />
                    <StatusPill label={v.is_published ? 'Publik' : 'Draf'} tone={v.is_published ? 'green' : 'amber'} />
                  </div>
                  <p className="mt-0.5 text-xs text-tki-muted">{v.video_path}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlayingVideo(v)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-tki-ink px-3.5 text-xs font-semibold text-white hover:bg-tki-ink-hover dark:bg-white dark:text-tki-ink"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Putar
                </button>
                {canWrite && (
                  <>
                    <button type="button" onClick={() => openVideo(v)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-black/[0.08] bg-white text-tki-ink dark:border-white/10 dark:bg-white/[0.06] dark:text-white" aria-label="Edit video">
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => void deleteVideo(v)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300" aria-label="Hapus video">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'faqs' && (
        <div className={`divide-y divide-black/[0.06] overflow-hidden rounded-2xl dark:divide-white/[0.06] ${card}`}>
          {faqs.filter((f) => !q || f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q)).map((f, idx) => (
            <div key={f.id} className="flex flex-wrap items-start justify-between gap-4 p-5">
              <div className="flex min-w-0 items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tki-ink font-[family-name:var(--font-display)] text-sm font-extrabold text-white dark:bg-tki-bright/20 dark:text-tki-bright">
                  {idx + 1}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold">{f.question}</h3>
                    <StatusPill label={f.is_published ? 'Publik' : 'Draf'} tone={f.is_published ? 'green' : 'amber'} />
                    {f.link_label && <StatusPill label={`Tautan: ${f.link_label}`} tone="neutral" />}
                  </div>
                  <p className="mt-1 max-w-3xl text-xs leading-relaxed text-tki-muted dark:text-zinc-300/75">
                    {f.answer}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewFaq(f)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-tki-rule bg-tki-tint px-3 text-xs font-semibold text-tki-accent hover:bg-tki-soft-hover dark:border-tki-bright/25 dark:bg-tki-bright/15 dark:text-tki-bright"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Pratinjau
                </button>
                {canWrite && (
                  <>
                    <button type="button" onClick={() => openFaq(f)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-black/[0.08] bg-white text-tki-ink dark:border-white/10 dark:bg-white/[0.06] dark:text-white" aria-label="Edit FAQ">
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => void deleteFaq(f)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300" aria-label="Hapus FAQ">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Brochure Modal */}
      <AdminModal
        open={bModal}
        title={bId ? 'Edit Brosur' : 'Tambah Brosur'}
        onClose={() => setBModal(false)}
        previewTitle="Pratinjau Kartu Brosur"
        preview={
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm dark:border-white/10 dark:bg-tki-surface">
            <div className="flex h-52 items-center justify-center bg-tki-tint p-4 dark:bg-white/[0.05]">
              {bCoverPath.trim() ? (
                <MediaThumb src={bCoverPath.trim()} alt={bTitle || 'Sampul brosur'} className="max-h-full max-w-full rounded-md object-contain shadow-md" />
              ) : (
                <div className="flex flex-col items-center gap-1.5 text-tki-muted">
                  <FileText className="h-9 w-9 text-[#3f6b4b]" />
                  <span className="text-[11px]">Belum ada poster sampul</span>
                </div>
              )}
            </div>
            <div className="space-y-1.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-[family-name:var(--font-display)] text-base font-bold">
                  {bTitle.trim() || 'Judul Brosur'}
                </h4>
                <span className="text-[11px] text-tki-muted">{bPages || 1} hlm</span>
              </div>
              {bSub.trim() && <p className="text-xs text-tki-muted dark:text-zinc-400">{bSub}</p>}
              <p className="pt-1 text-[11px] font-medium text-tki-accent dark:text-tki-bright">
                PDF · {bSize || '1,0 MB'} · {bEdition === 'main' ? 'Utama' : bEdition === 'print' ? 'Cetak' : 'Peta'}
              </p>
            </div>
          </div>
        }
      >
        <form onSubmit={(e) => void saveBrochure(e)} className="space-y-3.5">
          <DraftStatusBar
            savedAt={bDraftAt}
            pendingRestoreAt={bPending?.savedAt ?? null}
            onRestore={() => {
              if (!bPending) return;
              const d = bPending.data;
              setBTitle(d.title); setBSlug(d.slug); setBCluster(d.cluster); setBSub(d.sub);
              setBPath(d.path); setBAssetId(d.assetId); setBCoverPath(d.coverPath ?? ''); setBCoverAssetId(d.coverAssetId ?? null); setBPages(d.pages); setBSize(d.size);
              setBEdition(d.edition); setBSort(d.sort); setBPub(d.pub);
              setBDraftAt(bPending.savedAt); setBPending(null);
            }}
            onDiscard={() => { clearDraft(bScope); setBPending(null); setBDraftAt(null); }}
          />
          <div><label className={label}>Judul Brosur</label><input className={input} required value={bTitle} onChange={(e) => { setBTitle(e.target.value); if (!bId) setBSlug(slugify(e.target.value)); }} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={label}>Nama Tautan (otomatis)</label><input className={input} required value={bSlug} onChange={(e) => setBSlug(e.target.value)} placeholder="otomatis-dari-judul" /></div>
            <div><label className={label}>Klaster (opsional)</label><input className={input} value={bCluster} onChange={(e) => setBCluster(e.target.value)} placeholder="gardenville" /></div>
          </div>
          <div><label className={label}>Keterangan Singkat</label><input className={input} value={bSub} onChange={(e) => setBSub(e.target.value)} /></div>
          <div>
            <div className="flex items-center justify-between">
              <label className={label}>Lokasi File PDF</label>
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('brochure')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">
                  Pilih dari Foto &amp; File
                </button>
              )}
            </div>
            <input className={input} required value={bPath} onChange={(e) => setBPath(e.target.value)} placeholder="/media/brosur/nama.pdf" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className={label}>Poster / Gambar Sampul (opsional)</label>
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('brochure-cover')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">
                  Pilih Foto Sampul
                </button>
              )}
            </div>
            <input className={input} value={bCoverPath} onChange={(e) => { setBCoverPath(e.target.value); setBCoverAssetId(null); }} placeholder="Kosongkan untuk sampul bawaan atau pilih foto" />
            {bCoverPath.trim() && (
              <div className="mt-2 flex items-center gap-3 rounded-xl border border-black/[0.06] bg-[#fafbfc] p-2 dark:border-white/10 dark:bg-white/[0.03]">
                <img src={bCoverPath.trim()} alt="Pratinjau sampul brosur" className="h-14 w-11 rounded-md object-cover" />
                <span className="truncate text-[11px] text-tki-muted">Pratinjau sampul brosur</span>
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className={label}>Halaman</label><input className={input} type="number" min="1" value={bPages} onChange={(e) => setBPages(e.target.value)} /></div>
            <div><label className={label}>Ukuran</label><input className={input} value={bSize} onChange={(e) => setBSize(e.target.value)} placeholder="6,8 MB" /></div>
            <div>
              <label className={label}>Edisi</label>
              <select className={input} value={bEdition} onChange={(e) => setBEdition(e.target.value as 'main' | 'print' | 'map')}>
                <option value="main">Utama</option>
                <option value="print">Cetak</option>
                <option value="map">Peta</option>
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={bPub} onChange={(e) => setBPub(e.target.checked)} />
              Tampilkan di website
            </label>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      {/* Video Modal */}
      <AdminModal
        open={vModal}
        title={vId ? 'Edit Video' : 'Tambah Video'}
        onClose={() => setVModal(false)}
        previewTitle="Pratinjau Kartu Video"
        preview={
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-sm dark:border-white/10 dark:bg-tki-surface">
            <div className="relative flex aspect-video items-center justify-center bg-tki-ink">
              <MediaThumb
                src={vPoster}
                alt={vTitle || 'Poster video'}
                className="h-full w-full"
                fallbackIcon={<Film className="h-10 w-10 text-white/60" />}
              />
              <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white">
                {vDuration || '00:30'}
              </span>
            </div>
            <div className="p-4">
              <h4 className="font-[family-name:var(--font-display)] text-base font-bold">
                {vTitle.trim() || 'Judul Video'}
              </h4>
              <p className="mt-1 truncate text-[11px] text-tki-muted">{vPath || 'Belum memilih file video'}</p>
            </div>
          </div>
        }
      >
        <form onSubmit={(e) => void saveVideo(e)} className="space-y-3.5">
          <DraftStatusBar
            savedAt={vDraftAt}
            pendingRestoreAt={vPending?.savedAt ?? null}
            onRestore={() => {
              if (!vPending) return;
              const d = vPending.data;
              setVTitle(d.title); setVSlug(d.slug); setVDuration(d.duration); setVPoster(d.poster);
              setVPath(d.path); setVPosterId(d.posterId); setVVideoId(d.videoId); setVSort(d.sort); setVPub(d.pub);
              setVDraftAt(vPending.savedAt); setVPending(null);
            }}
            onDiscard={() => { clearDraft(vScope); setVPending(null); setVDraftAt(null); }}
          />
          <div><label className={label}>Judul Video</label><input className={input} required value={vTitle} onChange={(e) => { setVTitle(e.target.value); if (!vId) setVSlug(slugify(e.target.value)); }} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={label}>Nama Tautan (otomatis)</label><input className={input} required value={vSlug} onChange={(e) => setVSlug(e.target.value)} placeholder="otomatis-dari-judul" /></div>
            <div><label className={label}>Durasi</label><input className={input} required value={vDuration} onChange={(e) => setVDuration(e.target.value)} placeholder="02:21" /></div>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className={label}>File Poster</label>
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('poster')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">
                  Pilih Foto
                </button>
              )}
            </div>
            <input className={input} required value={vPoster} onChange={(e) => setVPoster(e.target.value)} placeholder="/media/kawasan.webp" />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className={label}>File Video</label>
              {canReadMedia && (
                <button type="button" onClick={() => setPicker('video')} className="cursor-pointer text-[11px] font-semibold text-tki-accent hover:underline dark:text-tki-bright">
                  Pilih Video
                </button>
              )}
            </div>
            <input className={input} required value={vPath} onChange={(e) => setVPath(e.target.value)} placeholder="/media/kawasan.mp4" />
          </div>
          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={vPub} onChange={(e) => setVPub(e.target.checked)} />
              Tampilkan di website
            </label>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      {/* FAQ Modal */}
      <AdminModal
        open={fModal}
        title={fId ? 'Edit Tanya Jawab' : 'Tambah Tanya Jawab'}
        onClose={() => setFModal(false)}
        previewTitle="Pratinjau Tampilan FAQ"
        preview={
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-sm dark:border-white/10 dark:bg-tki-elev-1">
            <p className="text-[10.5px] font-semibold text-tki-accent uppercase dark:text-tki-bright">Tanya Jawab</p>
            <h4 className="mt-1.5 text-sm font-bold leading-snug">
              {fQuestion.trim() || 'Pertanyaan akan tampil di sini?'}
            </h4>
            <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-tki-muted dark:text-zinc-300">
              {fAnswer.trim() || 'Jawaban lengkap akan terlihat langsung saat Anda mengetik.'}
            </p>
            {fLinkLabel.trim() && (
              <span className="mt-3 inline-block text-xs font-semibold text-tki-accent underline underline-offset-4 dark:text-tki-bright">
                {fLinkLabel}
              </span>
            )}
          </div>
        }
      >
        <form onSubmit={(e) => void saveFaq(e)} className="space-y-3.5">
          <DraftStatusBar
            savedAt={fDraftAt}
            pendingRestoreAt={fPending?.savedAt ?? null}
            onRestore={() => {
              if (!fPending) return;
              const d = fPending.data;
              setFQuestion(d.question); setFAnswer(d.answer); setFLinkLabel(d.linkLabel);
              setFLinkHref(d.linkHref); setFSort(d.sort); setFPub(d.pub);
              setFDraftAt(fPending.savedAt); setFPending(null);
            }}
            onDiscard={() => { clearDraft(fScope); setFPending(null); setFDraftAt(null); }}
          />
          <div><label className={label}>Pertanyaan</label><input className={input} required value={fQuestion} onChange={(e) => setFQuestion(e.target.value)} /></div>
          <div><label className={label}>Jawaban</label><textarea className={input} rows={4} required value={fAnswer} onChange={(e) => setFAnswer(e.target.value)} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={label}>Label Tautan (opsional)</label><input className={input} value={fLinkLabel} onChange={(e) => setFLinkLabel(e.target.value)} placeholder="Lihat lokasi kantor" /></div>
            <div><label className={label}>Tujuan Tautan (opsional)</label><input className={input} value={fLinkHref} onChange={(e) => setFLinkHref(e.target.value)} placeholder="/kontak/#lokasi" /></div>
          </div>
          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={fPub} onChange={(e) => setFPub(e.target.checked)} />
              Tampilkan di website
            </label>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>

      <AssetPickerModal
        open={picker !== null}
        allowedKinds={picker === 'brochure' ? ['pdf'] : picker === 'video' ? ['video'] : ['image', 'hero']}
        onClose={() => setPicker(null)}
        onSelect={(asset, url) => {
          if (picker === 'brochure') {
            setBPath(url);
            setBAssetId(asset.id);
            setBSize(formatBytes(asset.actual_size_bytes ?? asset.expected_size_bytes));
          } else if (picker === 'brochure-cover') {
            setBCoverPath(url);
            setBCoverAssetId(asset.id);
          } else if (picker === 'poster') {
            setVPoster(url);
            setVPosterId(asset.id);
          } else if (picker === 'video') {
            setVPath(url);
            setVVideoId(asset.id);
          }
        }}
      />

      {/* Interactive PDF Brochure Preview Modal */}
      <AdminModal
        open={previewBrochure !== null}
        title={previewBrochure ? `Pratinjau Brosur · ${previewBrochure.title}` : 'Pratinjau Brosur'}
        subtitle={previewBrochure ? `${previewBrochure.pages} halaman · ${previewBrochure.size_label}` : undefined}
        onClose={() => setPreviewBrochure(null)}
        maxWidth="max-w-5xl"
      >
        {previewBrochure && (() => {
          const pdfUrl = resolveMediaThumb(previewBrochure.file_path) ?? previewBrochure.file_path;
          return (
            <div className="space-y-3">
              <iframe
                src={pdfUrl}
                title={`Pratinjau PDF ${previewBrochure.title}`}
                className="h-[68vh] w-full rounded-xl border border-slate-200 bg-white dark:border-white/10"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">Jika PDF tidak tampil di browser ini, buka langsung di tab baru.</span>
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-tki-ink px-4 py-2 font-semibold text-white hover:bg-tki-ink-hover dark:bg-white dark:text-tki-ink"
                >
                  Buka PDF di Tab Baru <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          );
        })()}
      </AdminModal>

      {/* Interactive Video Player Modal */}
      <AdminModal
        open={playingVideo !== null}
        title={playingVideo ? `Putar Video · ${playingVideo.title}` : 'Putar Video'}
        subtitle={playingVideo ? `Durasi ${playingVideo.duration}` : undefined}
        onClose={() => setPlayingVideo(null)}
        maxWidth="max-w-4xl"
      >
        {playingVideo && (() => {
          const videoUrl = resolveMediaThumb(playingVideo.video_path) ?? playingVideo.video_path;
          const posterUrl = resolveMediaThumb(playingVideo.poster_path) ?? undefined;
          return (
            <div className="space-y-3">
              <video
                key={videoUrl}
                src={videoUrl}
                poster={posterUrl}
                controls
                autoPlay
                playsInline
                className="max-h-[68vh] w-full rounded-xl bg-black"
              />
              <div className="flex justify-end">
                <a
                  href={videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/10"
                >
                  Buka Video di Tab Baru <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          );
        })()}
      </AdminModal>

      {/* Interactive FAQ Live Preview Modal */}
      <AdminModal
        open={previewFaq !== null}
        title="Pratinjau Tanya Jawab"
        subtitle="Tampilan kartu seperti yang dilihat pengunjung di halaman /faq/."
        onClose={() => setPreviewFaq(null)}
        maxWidth="max-w-2xl"
      >
        {previewFaq && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-white/10 dark:bg-tki-surface">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wide text-tki-accent uppercase dark:text-tki-bright">
                Pertanyaan Umum
              </span>
              <StatusPill label={previewFaq.is_published ? 'Publik' : 'Draf'} tone={previewFaq.is_published ? 'green' : 'amber'} />
            </div>
            <h4 className="font-[family-name:var(--font-display)] text-lg leading-snug font-bold text-tki-ink dark:text-white">
              {previewFaq.question}
            </h4>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {previewFaq.answer}
            </p>
            {previewFaq.link_label && previewFaq.link_href && (
              <a
                href={previewFaq.link_href.startsWith('http') ? previewFaq.link_href : `https://website-tki-production.up.railway.app${previewFaq.link_href}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 pt-2 text-xs font-semibold text-tki-accent underline underline-offset-4 dark:text-tki-bright"
              >
                {previewFaq.link_label} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}
      </AdminModal>
    </div>
  );
}
