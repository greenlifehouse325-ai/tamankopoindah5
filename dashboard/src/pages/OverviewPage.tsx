import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  BookOpen,
  Box,
  Building2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  HardDrive,
  History,
  MessageSquareText,
  Newspaper,
  Plus,
  RefreshCw,
  Rocket,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import type { RouteKey } from '../components/AdminShell';
import { useAdmin } from '../lib/admin-context';
import { apiFetch } from '../lib/api';
import {
  clearAllLocalDrafts,
  formatDraftTime,
  getDismissedReminderSig,
  listSavedDrafts,
  setDismissedReminderSig,
  type SavedDraftSummary,
} from '../lib/use-draft';
import type {
  ArticleDetail,
  AssetRecord,
  BrochureRecord,
  ClusterDetail,
  CursorPage,
  FacilityRecord,
  FaqRecord,
  Model3dRecord,
  VideoRecord,
} from '../lib/types';

type ChartMode = 'units' | 'distribution' | 'area';

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

function HairlineTooltip({
  active,
  payload,
  label,
  unit = '',
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  unit?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-900/10 bg-white px-3 py-2 text-xs text-[#0f172a] shadow-lg dark:border-white/12 dark:bg-[#161c26] dark:text-[#f8fafc]">
      {label && <p className="mb-1 font-semibold">{label}</p>}
      <div className="space-y-0.5">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 tabular-nums">
            <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-300">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? '#2563eb' }}
              />
              {entry.name}
            </span>
            <span className="font-semibold">
              {entry.value ?? 0}
              {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ReadinessGauge({ pct, isDark, replayKey }: { pct: number; isDark: boolean; replayKey: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const [animPct, setAnimPct] = useState(0);

  useEffect(() => {
    setAnimPct(0);
    const raf1 = window.requestAnimationFrame(() => {
      const raf2 = window.requestAnimationFrame(() => setAnimPct(clamped));
      return raf2;
    });
    return () => window.cancelAnimationFrame(raf1);
  }, [clamped, replayKey]);

  const r = 42;
  const cx = 60;
  const cy = 54;
  const startDeg = 185;
  const sweepDeg = 170;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const pt = (deg: number, radius: number) => ({
    x: cx + radius * Math.cos(toRad(deg)),
    y: cy + radius * Math.sin(toRad(deg)),
  });
  const start = pt(startDeg, r);
  const end = pt(startDeg + sweepDeg, r);
  const trackD = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} A ${r} ${r} 0 0 1 ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  const arcLen = (sweepDeg / 360) * 2 * Math.PI * r;
  const dashOffset = arcLen * (1 - animPct / 100);
  const needleRot = -85 + (animPct / 100) * 170;
  const ticks = [0, 25, 50, 75, 100];

  return (
    <svg viewBox="0 0 120 68" className="h-[74px] w-[128px] shrink-0" aria-hidden="true">
      {/* Subtle outer tick marks */}
      {ticks.map((t) => {
        const deg = startDeg + (t / 100) * sweepDeg;
        const p1 = pt(deg, r + 7);
        const p2 = pt(deg, r + 11);
        return (
          <line
            key={t}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={isDark ? 'rgba(148,163,184,0.35)' : '#94a3b8'}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        );
      })}
      {/* Soft track */}
      <path
        d={trackD}
        fill="none"
        stroke={isDark ? 'rgba(148,163,184,0.18)' : '#e2e8f0'}
        strokeWidth="9"
        strokeLinecap="round"
      />
      {/* Animated active blue progress arc */}
      <path
        d={trackD}
        fill="none"
        stroke="#2563eb"
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={arcLen}
        strokeDashoffset={dashOffset}
        style={{ transition: 'stroke-dashoffset 880ms cubic-bezier(0.22, 1, 0.36, 1)' }}
      />
      {/* Rotating precision speedometer needle */}
      <g
        style={{
          transform: `rotate(${needleRot}deg)`,
          transformOrigin: `${cx}px ${cy}px`,
          transition: 'transform 900ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <path
          d={`M ${cx - 2.6} ${cy} L ${cx} ${cy - (r - 9)} L ${cx + 2.6} ${cy} Z`}
          fill={isDark ? '#f8fafc' : '#0f172a'}
        />
      </g>
      <circle cx={cx} cy={cy} r="6" fill={isDark ? '#0f172a' : '#ffffff'} stroke="#2563eb" strokeWidth="2.5" />
      <circle cx={cx} cy={cy} r="2.2" fill="#2563eb" />
    </svg>
  );
}

type OverviewDraftCache = {
  ts: number;
  clusters: ClusterDetail[];
  publishedTotals: { total: number; published: number };
  draftCounts: {
    clusters: number;
    facilities: number;
    articles: number;
    models3d: number;
    resources: number;
    pendingMedia: number;
  };
};

// Short cache stops rapid reloads / tab switches from firing 9 parallel API calls and hitting 429
let overviewCache: OverviewDraftCache | null = null;
const OVERVIEW_CACHE_TTL_MS = 30_000;

export function OverviewPage({ onNavigate }: { onNavigate: (r: RouteKey) => void }) {
  const { stats, refreshStats, hasPermission, showToast, confirmAction } = useAdmin();
  const { isDark } = useAdminTheme();

  const [clusters, setClusters] = useState<ClusterDetail[]>(() => overviewCache?.clusters ?? []);
  const [chartMode, setChartMode] = useState<ChartMode>('units');
  const [refreshing, setRefreshing] = useState(false);
  const [chartReplayKey, setChartReplayKey] = useState(0);
  const lastManualRefreshRef = useRef(0);
  const [publishing, setPublishing] = useState(false);
  const [reminderExpanded, setReminderExpanded] = useState(false);
  const [draftCounts, setDraftCounts] = useState(
    () =>
      overviewCache?.draftCounts ?? {
        clusters: 0,
        facilities: 0,
        articles: 0,
        models3d: 0,
        resources: 0,
        pendingMedia: 0,
      },
  );
  const [publishedTotals, setPublishedTotals] = useState(
    () => overviewCache?.publishedTotals ?? { total: 0, published: 0 },
  );
  const [localDrafts, setLocalDrafts] = useState<SavedDraftSummary[]>([]);
  const [dismissedSig, setDismissedSig] = useState<string | null>(() => getDismissedReminderSig());

  const canReadContent = hasPermission('content:read');
  const canWriteContent = hasPermission('content:write');
  const canReadMedia = hasPermission('media:read');
  const canReadModels = hasPermission('models3d:read');
  const canReadAudit = hasPermission('audit:read');

  const loadDetails = useCallback(async (manual = false) => {
    const now = Date.now();
    // 4s cooldown on manual Segarkan prevents hitting rate limit while still replaying every chart animation!
    if (manual && now - lastManualRefreshRef.current < 4_000) {
      setChartReplayKey((k) => k + 1);
      showToast('Grafik diperbarui dari data terbaru.', 'info');
      return;
    }
    if (!manual && overviewCache && now - overviewCache.ts < OVERVIEW_CACHE_TTL_MS) {
      setClusters(overviewCache.clusters);
      setPublishedTotals(overviewCache.publishedTotals);
      setDraftCounts(overviewCache.draftCounts);
      setLocalDrafts(listSavedDrafts());
      return;
    }
    if (manual) lastManualRefreshRef.current = now;
    setRefreshing(true);
    try {
      setLocalDrafts(listSavedDrafts());
      if (manual) {
        await refreshStats();
      }
      const [clusterList, articles, facilities, brochures, videos, faqs, models, pendingMedia] = await Promise.all([
        canReadContent ? apiFetch<ClusterDetail[]>('/api/v1/admin/clusters').catch(() => overviewCache?.clusters ?? []) : Promise.resolve([]),
        canReadContent ? apiFetch<ArticleDetail[]>('/api/v1/admin/articles').catch(() => []) : Promise.resolve([]),
        canReadContent ? apiFetch<FacilityRecord[]>('/api/v1/admin/facilities').catch(() => []) : Promise.resolve([]),
        canReadContent ? apiFetch<BrochureRecord[]>('/api/v1/admin/brochures').catch(() => []) : Promise.resolve([]),
        canReadContent ? apiFetch<VideoRecord[]>('/api/v1/admin/videos').catch(() => []) : Promise.resolve([]),
        canReadContent ? apiFetch<FaqRecord[]>('/api/v1/admin/faqs').catch(() => []) : Promise.resolve([]),
        canReadModels ? apiFetch<Model3dRecord[]>('/api/v1/admin/models3d').catch(() => []) : Promise.resolve([]),
        canReadMedia
          ? apiFetch<CursorPage<AssetRecord>>('/api/v1/admin/media?status=pending&limit=50')
              .then((p) => p.items.length)
              .catch(() => 0)
          : Promise.resolve(0),
      ]);
      const totalItems =
        clusterList.length + articles.length + facilities.length + brochures.length + videos.length + faqs.length + models.length;
      const pubItems =
        clusterList.filter((c) => c.is_published).length +
        articles.filter((a) => a.is_published).length +
        facilities.filter((f) => f.is_published).length +
        brochures.filter((b) => b.is_published).length +
        videos.filter((v) => v.is_published).length +
        faqs.filter((f) => f.is_published).length +
        models.filter((m) => m.is_published).length;
      const nextPublished = { total: totalItems, published: pubItems };
      const nextDraftCounts = {
        clusters: clusterList.filter((c) => !c.is_published).length,
        facilities: facilities.filter((f) => !f.is_published).length,
        articles: articles.filter((a) => !a.is_published).length,
        models3d: models.filter((m) => !m.is_published).length,
        resources:
          brochures.filter((b) => !b.is_published).length +
          videos.filter((v) => !v.is_published).length +
          faqs.filter((f) => !f.is_published).length,
        pendingMedia,
      };
      overviewCache = {
        ts: Date.now(),
        clusters: clusterList,
        publishedTotals: nextPublished,
        draftCounts: nextDraftCounts,
      };
      setClusters(clusterList);
      setPublishedTotals(nextPublished);
      setDraftCounts(nextDraftCounts);
      setChartReplayKey((k) => k + 1);
      if (manual) {
        showToast('Data dan grafik berhasil disegarkan.');
      }
    } finally {
      setRefreshing(false);
    }
  }, [refreshStats, canReadContent, canReadModels, canReadMedia, showToast]);

  const handlePublishWebsite = async () => {
    setPublishing(true);
    try {
      await apiFetch('/api/v1/admin/sync/publish', { method: 'POST', body: '{}' });
      overviewCache = null;
      setDismissedReminderSig(null);
      setDismissedSig(null);
      showToast('Perubahan berhasil dikirim ke proses publikasi website.');
      await refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menerbitkan perubahan.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  const panelClass = isDark
    ? 'border border-white/[0.08] bg-[#0b0f16]'
    : 'border border-slate-900/[0.08] bg-white shadow-[0_2px_12px_rgba(15,23,42,0.03)]';

  const clusterChartData = useMemo(
    () =>
      clusters.slice(0, 8).map((c) => {
        const sold = c.units.filter((u) => u.is_sold).length;
        const available = c.units.length - sold;
        const avgLb = c.units.length
          ? Math.round(c.units.reduce((acc, u) => acc + Number(u.building || 0), 0) / c.units.length)
          : 0;
        const avgLt = c.units.length
          ? Math.round(c.units.reduce((acc, u) => acc + Number(u.land || 0), 0) / c.units.length)
          : 0;
        return {
          name: c.name.replace(/^S\.O\.H\.O\.\s*/i, 'SOHO '),
          Tersedia: available,
          Terjual: sold,
          'Rata LB': avgLb,
          'Rata LT': avgLt,
        };
      }),
    [clusters],
  );

  const compositionData = useMemo(
    () => [
      { name: 'Rumah', route: 'clusters' as RouteKey, value: stats?.unitsCount ?? 0, color: isDark ? '#f8fafc' : '#0f172a' },
      { name: 'Berita', route: 'articles' as RouteKey, value: stats?.articlesCount ?? 0, color: '#2563eb' },
      { name: 'Tur 3D', route: 'models3d' as RouteKey, value: stats?.models3dCount ?? 0, color: '#0ea5e9' },
      { name: 'Fasilitas', route: 'facilities' as RouteKey, value: stats?.facilitiesCount ?? 0, color: '#38bdf8' },
      { name: 'Brosur', route: 'resources' as RouteKey, value: stats?.brochuresCount ?? 0, color: '#60a5fa' },
      { name: 'File', route: 'media' as RouteKey, value: stats?.assetsCount ?? 0, color: '#0284c7' },
      { name: 'Klaster', route: 'clusters' as RouteKey, value: stats?.clustersCount ?? 0, color: isDark ? '#475569' : '#cbd5e1' },
    ],
    [stats, isDark],
  );

  const totalEntities = useMemo(
    () => compositionData.reduce((sum, item) => sum + item.value, 0),
    [compositionData],
  );

  const totalUnits = stats?.unitsCount ?? 0;

  const distributionData = useMemo(
    () => [
      { name: 'Klaster', total: stats?.clustersCount ?? 0 },
      { name: 'Rumah', total: stats?.unitsCount ?? 0 },
      { name: 'Fasilitas', total: stats?.facilitiesCount ?? 0 },
      { name: 'Berita', total: stats?.articlesCount ?? 0 },
      { name: 'Tur 3D', total: stats?.models3dCount ?? 0 },
      { name: 'File', total: stats?.assetsCount ?? 0 },
      { name: 'Pesan', total: stats?.inquiriesTotalCount ?? 0 },
    ],
    [stats],
  );

  const compactKpis = [
    { label: 'Klaster', value: stats?.clustersCount ?? 0, icon: Building2, route: 'clusters' as RouteKey },
    { label: 'Berita', value: stats?.articlesCount ?? 0, icon: Newspaper, route: 'articles' as RouteKey },
    { label: 'Pesan Baru', value: stats?.inquiriesNewCount ?? 0, icon: MessageSquareText, route: 'inquiries' as RouteKey },
    { label: 'Tur 3D', value: stats?.models3dCount ?? 0, icon: Box, route: 'models3d' as RouteKey },
  ];

  const gridStroke = isDark ? 'rgba(148,163,184,0.1)' : 'rgba(15,23,42,0.06)';
  const axisTick = { fontSize: 10.5, fill: isDark ? '#94a3b8' : '#64748b' };

  const unpublishedItems = useMemo(
    () =>
      [
        { key: 'clusters' as RouteKey, label: 'Klaster draf', count: draftCounts.clusters },
        { key: 'facilities' as RouteKey, label: 'Fasilitas draf', count: draftCounts.facilities },
        { key: 'articles' as RouteKey, label: 'Berita draf', count: draftCounts.articles },
        { key: 'models3d' as RouteKey, label: 'Tur 3D draf', count: draftCounts.models3d },
        { key: 'resources' as RouteKey, label: 'Brosur/Video/FAQ draf', count: draftCounts.resources },
        { key: 'media' as RouteKey, label: 'File menunggu', count: draftCounts.pendingMedia },
      ].filter((item) => item.count > 0),
    [draftCounts],
  );
  const totalUnpublished = unpublishedItems.reduce((sum, i) => sum + i.count, 0);
  const pendingCount = stats?.syncState?.dirty ? stats.syncState.pending_changes : 0;
  const hasReminder = pendingCount > 0 || totalUnpublished > 0 || localDrafts.length > 0;
  const reminderSig = `${pendingCount}:${totalUnpublished}:${localDrafts.length}`;
  const showReminderBar = hasReminder && dismissedSig !== reminderSig;

  const readinessPct =
    publishedTotals.total > 0
      ? Math.round((publishedTotals.published / publishedTotals.total) * 100)
      : pendingCount === 0
        ? 100
        : 85;

  const handleDismissReminder = () => {
    setDismissedReminderSig(reminderSig);
    setDismissedSig(reminderSig);
    setReminderExpanded(false);
    showToast('Pengingat disembunyikan. Tetap tersedia lewat ikon lonceng.', 'info');
  };

  const handleClearLocalDrafts = async () => {
    const ok = await confirmAction({
      badgeText: 'Hapus Draf Lokal',
      title: `Hapus semua ${localDrafts.length} draf lokal?`,
      description: 'Draf ketikan sementara di browser ini akan dibersihkan. Data yang sudah tersimpan di server tetap aman.',
      confirmLabel: 'Hapus Draf',
      cancelLabel: 'Batal',
      tone: 'danger',
    });
    if (!ok) return;
    const removed = clearAllLocalDrafts();
    setLocalDrafts([]);
    showToast(`${removed} draf lokal berhasil dihapus.`, 'info');
  };

  return (
    <div className="flex flex-col gap-4 pt-2 pb-2 xl:min-h-full">
      {/* Compact Top Control Bar + Dismissible Single-Line Reminder */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {showReminderBar ? (
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-sky-200 bg-white py-1 pr-1.5 pl-3 text-xs shadow-2xs dark:border-sky-400/25 dark:bg-[#11161e]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span className="font-semibold text-[#0f172a] dark:text-white">
                {pendingCount > 0 ? `${pendingCount} belum terbit` : `${totalUnpublished} draf`}
                {localDrafts.length > 0 ? ` · ${localDrafts.length} lokal` : ''}
              </span>
              <button
                type="button"
                onClick={() => setReminderExpanded((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-0.5 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300"
              >
                Detail
                {reminderExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
              <button
                type="button"
                onClick={handleDismissReminder}
                title="Tutup pengingat"
                aria-label="Tutup pengingat"
                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-[#0f172a] dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : pendingCount > 0 || hasReminder ? (
            <button
              type="button"
              onClick={() => {
                setDismissedReminderSig(null);
                setDismissedSig(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-blue-700 hover:bg-sky-50 dark:border-white/10 dark:bg-[#11161e] dark:text-sky-300"
            >
              <BellRing className="h-3 w-3" />
              Tampilkan pengingat
            </button>
          ) : (
            <StatusPill label="Website sinkron" tone="green" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadDetails(true)}
            disabled={refreshing}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-slate-900/10 bg-white px-3 text-[11.5px] font-medium text-[#0f172a] transition hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-[#11161e] dark:text-white dark:hover:bg-[#18202c]"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          {canReadMedia && (
            <button
              type="button"
              onClick={() => onNavigate('media')}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-slate-900/10 bg-white px-3 text-[11.5px] font-medium text-[#0f172a] transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#11161e] dark:text-white dark:hover:bg-[#18202c]"
            >
              <HardDrive className="h-3 w-3 text-blue-600 dark:text-sky-400" />
              Upload
            </button>
          )}
          {canReadContent && (
            <button
              type="button"
              onClick={() => onNavigate('clusters')}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-slate-900/10 bg-white px-3 text-[11.5px] font-medium text-[#0f172a] transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#11161e] dark:text-white dark:hover:bg-[#18202c]"
            >
              <Plus className="h-3 w-3" />
              Klaster
            </button>
          )}
          {canWriteContent && (
            <button
              type="button"
              disabled={publishing}
              onClick={() => void handlePublishWebsite()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#0f172a] px-3.5 text-[11.5px] font-semibold text-white transition hover:bg-[#1e293b] disabled:opacity-60 dark:bg-white dark:text-[#0f172a]"
            >
              <Rocket className={`h-3 w-3 text-sky-400 dark:text-blue-600 ${publishing ? 'animate-pulse' : ''}`} />
              {publishing ? 'Menerbitkan...' : 'Terbitkan'}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Reminder Details Drawer (collapsed by default so charts stay above the fold!) */}
      {showReminderBar && reminderExpanded && (
        <section className={`rounded-2xl p-4 ${panelClass}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold text-[#0f172a] dark:text-white">
                Detail Pengingat Publikasi &amp; Draf
              </p>
              <p className="text-[11.5px] text-slate-600 dark:text-slate-300">
                Perubahan yang sudah tersimpan di server tidak bisa di-undo massal dari tombol ini. Anda dapat mengecek tiap item lewat <strong>Lihat Riwayat</strong>, menyembunyikan notif via <strong>Tutup</strong>, atau menyinkronkannya lewat <strong>Terbitkan Sekarang</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canReadAudit && (
                <button
                  type="button"
                  onClick={() => onNavigate('audit')}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-200"
                >
                  <History className="h-3 w-3" />
                  Lihat Riwayat
                </button>
              )}
              {localDrafts.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearLocalDrafts()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  <Trash2 className="h-3 w-3" />
                  Hapus Draf Lokal
                </button>
              )}
              <button
                type="button"
                onClick={handleDismissReminder}
                className="inline-flex h-8 cursor-pointer items-center rounded-full border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/12 dark:bg-white/[0.06] dark:text-slate-200"
              >
                Tutup
              </button>
              {pendingCount > 0 && canWriteContent && (
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => void handlePublishWebsite()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-blue-600 px-3.5 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Rocket className="h-3 w-3" />
                  Terbitkan Sekarang
                </button>
              )}
            </div>
          </div>

          {(unpublishedItems.length > 0 || localDrafts.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
              {unpublishedItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onNavigate(item.key)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-semibold text-[#0f172a] hover:border-blue-400 dark:border-sky-400/25 dark:bg-sky-500/12 dark:text-slate-100"
                >
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                    {item.count}
                  </span>
                  {item.label}
                  <ArrowRight className="h-3 w-3 opacity-60" />
                </button>
              ))}
              {localDrafts.map((d) => (
                <button
                  key={d.scope}
                  type="button"
                  onClick={() => onNavigate(d.route)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-sky-100 dark:bg-white/[0.06] dark:text-slate-200"
                >
                  <span className="font-semibold">{d.label}</span>
                  <span className="text-[10px] text-slate-500">({formatDraftTime(d.savedAt)})</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Row 1: Compact Flat White Hero Card w/ Solid Sky-Cloud Motif + Illustration (8) | Readiness Card (4) */}
      <div className="grid gap-3.5 xl:grid-cols-12">
        <section
          className={`relative overflow-hidden rounded-[24px] xl:col-span-8 ${
            isDark
              ? 'border border-white/[0.08] bg-gradient-to-r from-[#0d1f3c] via-[#0d182b] to-[#0b0f16] text-white'
              : 'border border-slate-200/90 bg-gradient-to-r from-[#0f2447] via-[#1a3a70] via-48% to-white text-white shadow-[0_8px_24px_rgba(15,36,71,0.12)]'
          }`}
        >
          <div className="relative z-10 grid items-center gap-4 px-6 py-5 sm:grid-cols-12">
            <div className="flex flex-col justify-center gap-4 sm:col-span-7">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-sky-200">
                  Ringkasan Eksekutif
                </p>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-[family-name:var(--font-display)] text-5xl leading-none font-extrabold tracking-tight text-white tabular-nums">
                    {totalUnits}
                  </span>
                  <span className="text-sm font-medium text-sky-100/90">
                    unit aktif
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-sky-100/80">
                  {stats?.clustersCount ?? 0} klaster terdaftar · {publishedTotals.published} konten sudah tayang · {stats?.inquiriesNewCount ?? 0} pesan menunggu balasan.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
                {canReadContent && (
                  <button
                    type="button"
                    onClick={() => onNavigate('clusters')}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3.5 text-[11px] font-bold text-[#0f2447] transition hover:bg-sky-50"
                  >
                    <Plus className="h-3 w-3 text-blue-600" />
                    Tambah Klaster
                  </button>
                )}
                {canReadContent && (
                  <button
                    type="button"
                    onClick={() => onNavigate('articles')}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-white/25 bg-white/12 px-3.5 text-[11px] font-semibold text-white transition hover:bg-white/22"
                  >
                    <Newspaper className="h-3 w-3 text-sky-300" />
                    Tulis Berita
                  </button>
                )}
                {canReadMedia && (
                  <button
                    type="button"
                    onClick={() => onNavigate('media')}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-white/25 bg-white/12 px-3.5 text-[11px] font-semibold text-white transition hover:bg-white/22"
                  >
                    <HardDrive className="h-3 w-3 text-sky-300" />
                    Upload File
                  </button>
                )}
              </div>
            </div>

            <div className="relative flex items-center justify-center sm:col-span-5">
              <div className="flex w-full max-w-[270px] items-center justify-center p-1">
                <img
                  src={isDark ? '/images/dashboard-hero-art-dark.png' : '/images/dashboard-hero-art.png'}
                  alt="Ilustrasi manajemen properti Taman Kopo Indah"
                  className="h-[156px] w-full object-contain sm:h-[172px]"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Right Flat White Readiness Card */}
        <section className={`flex flex-col justify-between rounded-[24px] p-5 xl:col-span-4 ${panelClass}`}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-[family-name:var(--font-display)] text-sm font-bold text-[#0f172a] dark:text-white">
                Kesiapan Website
              </h2>
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[10.5px] font-bold text-blue-700 dark:bg-sky-500/15 dark:text-sky-300">
                {pendingCount > 0 ? `${pendingCount} tertunda` : 'Sinkron'}
              </span>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="flex items-start gap-1">
                <span className="font-[family-name:var(--font-display)] text-4xl leading-none font-extrabold text-[#0f172a] tabular-nums dark:text-white">
                  {readinessPct}
                </span>
                <span className="mt-1 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  %
                </span>
              </div>
              <ReadinessGauge pct={readinessPct} isDark={isDark} replayKey={chartReplayKey} />
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {pendingCount > 0
                ? `${pendingCount} perubahan siap disinkronkan ke website utama.`
                : totalUnpublished > 0
                  ? `Sinkron. Ada ${totalUnpublished} item masih berupa draf.`
                  : 'Seluruh konten publik tayang & sinkron.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (pendingCount > 0 && canWriteContent) {
                void handlePublishWebsite();
              } else {
                onNavigate('guide');
              }
            }}
            className="mt-4 inline-flex w-fit cursor-pointer items-center gap-1.5 text-xs font-semibold text-blue-600 transition hover:text-blue-800 hover:underline dark:text-sky-400 dark:hover:text-sky-300"
          >
            {pendingCount > 0 && canWriteContent ? (
              <Rocket className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>
              {pendingCount > 0 && canWriteContent ? 'Terbitkan sekarang' : 'Panduan & Bantuan'}
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" />
          </button>
        </section>
      </div>

      {/* Slim Horizontal KPI Shortcut Pills Bar */}
      <div className="flex flex-wrap items-center gap-3">
        {compactKpis.map((item, idx) => {
          const Icon = item.icon;
          const iconTone =
            idx === 0
              ? 'bg-[#0f172a] text-white dark:bg-white dark:text-[#0f172a]'
              : 'bg-sky-50 text-blue-600 dark:bg-sky-500/15 dark:text-sky-300';
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`group inline-flex h-[74px] flex-1 min-w-[165px] cursor-pointer items-center justify-between gap-3 rounded-2xl px-5 text-left transition hover:border-blue-400 hover:bg-sky-50/50 dark:hover:border-sky-400/40 ${panelClass}`}
            >
              <span className="inline-flex min-w-0 items-center gap-3.5">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconTone}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="truncate text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {item.label}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-2">
                <span className="font-[family-name:var(--font-display)] text-2xl font-extrabold text-[#0f172a] tabular-nums dark:text-white">
                  {item.value}
                </span>
                <ChevronRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400" />
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 2 (Above the Fold): Status Rumah BarChart (7 cols) | Komposisi Isi Donut (5 cols) — flex-1 fills remaining viewport height cleanly */}
      <div className="grid gap-4 xl:min-h-[300px] xl:flex-1 xl:grid-cols-12">
        <section className={`flex flex-col rounded-[24px] p-5 xl:col-span-7 ${panelClass}`}>
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-sm font-bold text-[#0f172a] dark:text-white">
                {chartMode === 'units'
                  ? 'Status Rumah'
                  : chartMode === 'distribution'
                    ? 'Jumlah Data Website'
                    : 'Rata-rata Luas (m²)'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {chartMode === 'units'
                  ? 'Tersedia vs terjual per klaster.'
                  : chartMode === 'distribution'
                    ? 'Total item di setiap modul.'
                    : 'Perbandingan LB dan LT.'}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] dark:border-white/10 dark:bg-[#161c26]">
              {(
                [
                  ['units', 'Rumah'],
                  ['distribution', 'Data'],
                  ['area', 'Luas'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartMode(key)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 font-semibold transition ${
                    chartMode === key
                      ? 'bg-[#0f172a] text-white dark:bg-white dark:text-[#0f172a]'
                      : 'text-slate-500 hover:text-[#0f172a] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative min-h-[235px] w-full flex-1">
            <div key={`${chartMode}-${chartReplayKey}`} className="tki-bars-anim absolute inset-0">
            {chartMode === 'distribution' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis width={30} tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(56,189,248,0.06)' : 'rgba(37,99,235,0.05)' }}
                    content={<HairlineTooltip />}
                  />
                  <Bar dataKey="total" name="Total" isAnimationActive={false} radius={[8, 8, 0, 0]} maxBarSize={56}>
                    {distributionData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={
                          idx % 3 === 0
                            ? isDark
                              ? '#f8fafc'
                              : '#0f172a'
                            : idx % 3 === 1
                              ? '#2563eb'
                              : '#38bdf8'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : clusterChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Belum ada data klaster.
              </div>
            ) : chartMode === 'units' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart key={`units-${chartReplayKey}`} data={clusterChartData} barGap={6} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis width={30} tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} domain={[0, 'auto']} />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(56,189,248,0.06)' : 'rgba(37,99,235,0.05)' }}
                    content={<HairlineTooltip unit=" unit" />}
                  />
                  <Bar
                    dataKey="Tersedia"
                    stackId="u"
                    isAnimationActive={false}
                    fill={isDark ? '#e2e8f0' : '#0f172a'}
                    radius={[8, 8, 0, 0]}
                    maxBarSize={68}
                  />
                  <Bar
                    dataKey="Terjual"
                    stackId="u"
                    isAnimationActive={false}
                    fill="#2563eb"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={68}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart key={`area-${chartReplayKey}`} data={clusterChartData} barGap={6} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis width={36} tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} domain={[0, 'auto']} />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(56,189,248,0.06)' : 'rgba(37,99,235,0.05)' }}
                    content={<HairlineTooltip unit=" m²" />}
                  />
                  <Bar
                    dataKey="Rata LB"
                    isAnimationActive={false}
                    fill={isDark ? '#e2e8f0' : '#0f172a'}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="Rata LT"
                    isAnimationActive={false}
                    fill="#0ea5e9"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
            </div>
          </div>

          {chartMode !== 'distribution' && (
            <div className="mt-2 flex items-center gap-4 text-[10.5px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-xs bg-[#0f172a] dark:bg-slate-200" />
                {chartMode === 'units' ? 'Tersedia' : 'LB (m²)'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-xs ${chartMode === 'units' ? 'bg-[#2563eb]' : 'bg-[#0ea5e9]'}`} />
                {chartMode === 'units' ? 'Terjual' : 'LT (m²)'}
              </span>
            </div>
          )}
        </section>

        {/* Donut Composition right beside Status Rumah (above the fold!) */}
        <section className={`flex flex-col justify-between rounded-[24px] p-5 xl:col-span-5 ${panelClass}`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-sm font-bold text-[#0f172a] dark:text-white">
                Komposisi Isi
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Distribusi seluruh konten aktif di website.
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-sky-50 px-2.5 py-0.5 text-[10.5px] font-bold text-blue-700 dark:bg-sky-500/15 dark:text-sky-300">
              {compositionData.filter((d) => d.value > 0).length} kategori
            </span>
          </div>

          <div className="my-2 grid flex-1 items-center gap-4 sm:grid-cols-12">
            <div className="relative mx-auto h-[245px] w-full max-w-[260px] sm:col-span-6 xl:h-[315px] xl:max-w-[320px]">
              {/* Subtle soft backing ring so donut feels framed & polished */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-[8%] z-0 rounded-full border border-slate-200/70 bg-slate-50/60 dark:border-white/[0.07] dark:bg-white/[0.02]"
              />
              {/* Center count sits BELOW the tooltip layer so slice hover tooltip is never covered */}
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
                <div className="flex h-[50%] w-[50%] flex-col items-center justify-center rounded-full bg-white shadow-[0_4px_18px_rgba(15,23,42,0.06)] dark:bg-[#161c26]">
                  <span className="font-[family-name:var(--font-display)] text-3xl leading-none font-extrabold text-[#0f172a] tabular-nums dark:text-white xl:text-4xl">
                    {totalEntities}
                  </span>
                  <span className="mt-1 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">total item</span>
                </div>
              </div>
              <div className="relative z-20 h-full w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart key={`pie-${chartReplayKey}`}>
                    <Pie
                      data={compositionData.filter((d) => d.value > 0)}
                      dataKey="value"
                      nameKey="name"
                      isAnimationActive
                      animationBegin={0}
                      animationDuration={800}
                      animationEasing="ease-out"
                      innerRadius="58%"
                      outerRadius="92%"
                      paddingAngle={2.5}
                      stroke="none"
                    >
                      {compositionData
                        .filter((d) => d.value > 0)
                        .map((entry) => (
                          <Cell key={entry.name} fill={entry.color} className="cursor-pointer" />
                        ))}
                    </Pie>
                    <Tooltip wrapperStyle={{ zIndex: 50, pointerEvents: 'none' }} content={<HairlineTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="space-y-1.5 text-xs tabular-nums sm:col-span-6">
              {compositionData.map((item) => {
                const pct = totalEntities > 0 ? Math.round((item.value / totalEntities) * 100) : 0;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => onNavigate(item.route)}
                    className="group block w-full cursor-pointer rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-left transition hover:border-blue-400 hover:bg-sky-50/70 dark:border-white/[0.06] dark:bg-white/[0.025] dark:hover:border-sky-400/40 dark:hover:bg-white/[0.05]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 font-medium text-slate-700 group-hover:text-blue-700 dark:text-slate-200 dark:group-hover:text-sky-300">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="text-[10.5px] text-slate-400">{pct}%</span>
                        <span className="w-5 text-right font-bold text-[#0f172a] dark:text-white">{item.value}</span>
                      </span>
                    </div>
                    <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/10">
                      <div
                        className="h-full rounded-full transition-all duration-700 ease-out"
                        style={{ width: `${pct}%`, backgroundColor: item.color }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] dark:border-white/[0.06]">
            {(() => {
              const top = [...compositionData].sort((a, b) => b.value - a.value)[0];
              const topPct = top && totalEntities > 0 ? Math.round((top.value / totalEntities) * 100) : 0;
              return (
                <span className="text-slate-500 dark:text-slate-400">
                  Terbanyak: <strong className="text-[#0f172a] dark:text-white">{top?.name ?? '-'}</strong> ({topPct}%)
                </span>
              );
            })()}
            <button
              type="button"
              onClick={() => onNavigate('media')}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-blue-600 hover:underline dark:text-sky-400"
            >
              Kelola File <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
