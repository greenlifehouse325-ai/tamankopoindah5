import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Box,
  Building2,
  HardDrive,
  History,
  MessageSquareText,
  Newspaper,
  Plus,
  RefreshCw,
  Rocket,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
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
import { apiFetch, formatDateTime } from '../lib/api';
import { formatDraftTime, listSavedDrafts, type SavedDraftSummary } from '../lib/use-draft';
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

type ChartMode = 'distribution' | 'units' | 'area';
type ActivityTab = 'inquiries' | 'audit';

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
    <div className="rounded-lg border border-black/10 bg-white px-3 py-2 text-xs text-[#111315] shadow-md dark:border-white/12 dark:bg-[#1c1f24] dark:text-[#f5f6f7]">
      {label && <p className="mb-1 font-semibold">{label}</p>}
      <div className="space-y-0.5">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 tabular-nums">
            <span className="flex items-center gap-1.5 text-[#6b7280] dark:text-zinc-300/75">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? '#16a34a' }}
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

const STATUS_META: Array<{ key: 'new_count' | 'contacted_count' | 'scheduled_count' | 'closed_count'; label: string; color: string }> = [
  { key: 'new_count', label: 'Baru', color: '#c4713b' },
  { key: 'contacted_count', label: 'Dihubungi', color: '#1d242c' },
  { key: 'scheduled_count', label: 'Terjadwal', color: '#1b7f52' },
  { key: 'closed_count', label: 'Selesai', color: '#94a3b8' },
];

const STATUS_LABEL: Record<string, string> = {
  new: 'Baru',
  contacted: 'Dihubungi',
  scheduled: 'Terjadwal',
  closed: 'Selesai',
};

export function OverviewPage({ onNavigate }: { onNavigate: (r: RouteKey) => void }) {
  const { stats, refreshStats, hasPermission, showToast } = useAdmin();
  const { isDark } = useAdminTheme();

  const [clusters, setClusters] = useState<ClusterDetail[]>([]);
  const [chartMode, setChartMode] = useState<ChartMode>('distribution');
  const [activityTab, setActivityTab] = useState<ActivityTab>('inquiries');
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [draftCounts, setDraftCounts] = useState({
    clusters: 0,
    facilities: 0,
    articles: 0,
    models3d: 0,
    resources: 0,
    pendingMedia: 0,
  });
  const [localDrafts, setLocalDrafts] = useState<SavedDraftSummary[]>([]);

  const canReadContent = hasPermission('content:read');
  const canWriteContent = hasPermission('content:write');
  const canReadMedia = hasPermission('media:read');
  const canReadModels = hasPermission('models3d:read');
  const canReadInquiries = hasPermission('inquiries:read');
  const canReadAudit = hasPermission('audit:read');

  useEffect(() => {
    if (!canReadInquiries && canReadAudit) {
      setActivityTab('audit');
    }
  }, [canReadInquiries, canReadAudit]);

  const loadDetails = useCallback(async () => {
    setRefreshing(true);
    try {
      setLocalDrafts(listSavedDrafts());
      await refreshStats();
      const [clusterList, articles, facilities, brochures, videos, faqs, models, pendingMedia] = await Promise.all([
        canReadContent ? apiFetch<ClusterDetail[]>('/api/v1/admin/clusters').catch(() => []) : Promise.resolve([]),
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
      setClusters(clusterList);
      setDraftCounts({
        clusters: clusterList.filter((c) => !c.is_published).length,
        facilities: facilities.filter((f) => !f.is_published).length,
        articles: articles.filter((a) => !a.is_published).length,
        models3d: models.filter((m) => !m.is_published).length,
        resources:
          brochures.filter((b) => !b.is_published).length +
          videos.filter((v) => !v.is_published).length +
          faqs.filter((f) => !f.is_published).length,
        pendingMedia,
      });
    } finally {
      setRefreshing(false);
    }
  }, [refreshStats, canReadContent, canReadModels, canReadMedia]);

  const handlePublishWebsite = async () => {
    setPublishing(true);
    try {
      await apiFetch('/api/v1/admin/sync/publish', { method: 'POST', body: '{}' });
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
    ? 'border border-white/[0.08] bg-[#181b20]'
    : 'border border-[#1d242c]/[0.1] bg-[#f9f8f4]';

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
      { name: 'Tipe Rumah', value: stats?.unitsCount ?? 0, color: isDark ? '#eceae4' : '#1d242c' },
      { name: 'Berita', value: stats?.articlesCount ?? 0, color: isDark ? '#e39a62' : '#c4713b' },
      { name: 'Tur 3D', value: stats?.models3dCount ?? 0, color: isDark ? '#34d399' : '#1b7f52' },
      { name: 'Fasilitas', value: stats?.facilitiesCount ?? 0, color: '#64748b' },
      { name: 'Brosur', value: stats?.brochuresCount ?? 0, color: '#d89b6c' },
      { name: 'Video', value: stats?.videosCount ?? 0, color: '#475569' },
      { name: 'Foto & File', value: stats?.assetsCount ?? 0, color: '#0f766e' },
      { name: 'Klaster', value: stats?.clustersCount ?? 0, color: isDark ? '#334155' : '#cbd5e1' },
    ],
    [stats, isDark],
  );

  const totalEntities = useMemo(
    () => compositionData.reduce((sum, item) => sum + item.value, 0),
    [compositionData],
  );

  const inquiryTrendData = useMemo(() => {
    const fmt = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
    });
    const buckets = stats?.inquiryAnalytics?.daily_7d ?? [];
    return buckets.map((b) => ({
      key: b.date,
      label: fmt.format(new Date(`${b.date}T00:00:00+07:00`)),
      total: b.total,
    }));
  }, [stats]);

  const analytics = stats?.inquiryAnalytics;

  const totalUnits = stats?.unitsCount ?? 0;
  const soldUnits = stats?.soldUnitsCount ?? 0;

  const distributionData = useMemo(
    () => [
      { name: 'Klaster', total: stats?.clustersCount ?? 0 },
      { name: 'Rumah', total: stats?.unitsCount ?? 0 },
      { name: 'Fasilitas', total: stats?.facilitiesCount ?? 0 },
      { name: 'Berita', total: stats?.articlesCount ?? 0 },
      { name: 'Tur 3D', total: stats?.models3dCount ?? 0 },
      { name: 'Foto & File', total: stats?.assetsCount ?? 0 },
      { name: 'Pesan', total: stats?.inquiriesTotalCount ?? 0 },
    ],
    [stats],
  );

  const kpis = [
    {
      label: 'Klaster Aktif',
      value: stats?.clustersCount ?? 0,
      hint: `${totalUnits} tipe rumah · ${soldUnits} terjual`,
      icon: Building2,
      route: 'clusters' as RouteKey,
      hero: true,
    },
    {
      label: 'Berita & Promo',
      value: stats?.articlesCount ?? 0,
      hint: `${stats?.facilitiesCount ?? 0} fasilitas kawasan`,
      icon: Newspaper,
      route: 'articles' as RouteKey,
    },
    {
      label: 'Pesan Baru',
      value: stats?.inquiriesNewCount ?? 0,
      hint: `${stats?.inquiriesTotalCount ?? 0} total pesan masuk`,
      icon: MessageSquareText,
      route: 'inquiries' as RouteKey,
    },
    {
      label: 'Tur 3D & File',
      value: stats?.models3dCount ?? 0,
      hint: `${stats?.assetsCount ?? 0} foto & file tersimpan`,
      icon: Box,
      route: 'models3d' as RouteKey,
    },
  ];

  const gridStroke = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(18,20,23,0.06)';
  const axisTick = { fontSize: 11, fill: isDark ? '#9ca3af' : '#6b7280' };

  const unpublishedItems = useMemo(
    () =>
      [
        { key: 'clusters' as RouteKey, label: 'Klaster masih draf', count: draftCounts.clusters },
        { key: 'facilities' as RouteKey, label: 'Fasilitas masih draf', count: draftCounts.facilities },
        { key: 'articles' as RouteKey, label: 'Berita & promo masih draf', count: draftCounts.articles },
        { key: 'models3d' as RouteKey, label: 'Tur 3D belum terbit', count: draftCounts.models3d },
        { key: 'resources' as RouteKey, label: 'Brosur/Video/FAQ draf', count: draftCounts.resources },
        { key: 'media' as RouteKey, label: 'File menunggu verifikasi', count: draftCounts.pendingMedia },
      ].filter((item) => item.count > 0),
    [draftCounts],
  );
  const totalUnpublished = unpublishedItems.reduce((sum, i) => sum + i.count, 0);
  const hasReminder = Boolean(stats?.syncState?.dirty) || totalUnpublished > 0 || localDrafts.length > 0;

  return (
    <div className="space-y-5">
      {/* Compact Action Row + Sync State */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {stats?.syncState?.dirty ? (
            <StatusPill
              label={`${stats.syncState.pending_changes} perubahan belum diterbitkan`}
              tone="amber"
            />
          ) : (
            <StatusPill label="Website sinkron" tone="green" />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDetails()}
            disabled={refreshing}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white px-3 text-xs font-medium text-[#111315] transition-colors duration-150 hover:bg-[#f5f6f7] disabled:opacity-50 dark:border-white/10 dark:bg-[#141619] dark:text-white dark:hover:bg-[#1c1f24]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          {canReadMedia && (
            <button
              type="button"
              onClick={() => onNavigate('media')}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white px-3 text-xs font-medium text-[#111315] transition-colors duration-150 hover:bg-[#f5f6f7] dark:border-white/10 dark:bg-[#141619] dark:text-white dark:hover:bg-[#1c1f24]"
            >
              <HardDrive className="h-3.5 w-3.5 text-[#1b7f52] dark:text-[#34d399]" />
              Upload File
            </button>
          )}
          {canReadContent && (
            <button
              type="button"
              onClick={() => onNavigate('clusters')}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-black/[0.08] bg-white px-3 text-xs font-medium text-[#111315] transition-colors duration-150 hover:bg-[#f5f6f7] dark:border-white/10 dark:bg-[#141619] dark:text-white dark:hover:bg-[#1c1f24]"
            >
              <Plus className="h-3.5 w-3.5" />
              Atur Klaster
            </button>
          )}
          {canWriteContent && (
            <button
              type="button"
              disabled={publishing}
              onClick={() => void handlePublishWebsite()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#1d242c] px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#27303a] disabled:opacity-60 dark:bg-[#eceae4] dark:text-[#1d242c] dark:hover:bg-white"
            >
              <Rocket className={`h-3.5 w-3.5 ${publishing ? 'animate-pulse' : ''}`} />
              {publishing ? 'Menerbitkan...' : 'Terbitkan ke Website'}
            </button>
          )}
        </div>
      </div>

      {/* Pengingat Draf & Perubahan Belum Diterbitkan */}
      {hasReminder && (
        <section
          role="status"
          aria-label="Pengingat konten belum diterbitkan"
          className="rounded-2xl border border-[#c4713b]/25 bg-[#faefe6] p-4 sm:p-5 dark:border-[#e39a62]/30 dark:bg-[#e39a62]/12"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#c4713b]/15 text-[#9a5226] dark:bg-[#e39a62]/20 dark:text-[#f1b687]">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-xs font-bold text-[#7c3f18] dark:text-[#f6c49d]">
                  Pengingat: Ada konten yang belum diterbitkan atau masih berupa draf
                </h2>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#6e4a31] dark:text-zinc-200/85">
                  {stats?.syncState?.dirty
                    ? `${stats.syncState.pending_changes} perubahan belum dikirim ke website.`
                    : 'Beberapa item masih tersimpan sebagai draf dan belum tampil ke pengunjung website.'}
                </p>
              </div>
            </div>
            {stats?.syncState?.dirty && canWriteContent && (
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublishWebsite()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#1d242c] px-4 text-[11px] font-semibold text-white hover:bg-[#27303a] disabled:opacity-50 dark:bg-[#eceae4] dark:text-[#1d242c]"
              >
                <Rocket className="h-3.5 w-3.5" />
                {publishing ? 'Menerbitkan...' : 'Terbitkan Sekarang'}
              </button>
            )}
          </div>

          {unpublishedItems.length > 0 && (
            <div className="mt-3.5 flex flex-wrap gap-2">
              {unpublishedItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onNavigate(item.key)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#c4713b]/20 bg-white/90 px-3 py-1.5 text-[11px] font-semibold text-[#1d242c] transition hover:border-[#c4713b]/50 hover:bg-white dark:border-white/10 dark:bg-[#1c1f24] dark:text-zinc-100"
                >
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c4713b] px-1 text-[10px] font-bold text-white">
                    {item.count}
                  </span>
                  {item.label}
                  <ArrowRight className="h-3 w-3 opacity-60" />
                </button>
              ))}
            </div>
          )}

          {localDrafts.length > 0 && (
            <div className="mt-3 border-t border-[#c4713b]/15 pt-3 dark:border-white/10">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#7c3f18] dark:text-[#f6c49d]">
                <History className="h-3.5 w-3.5" />
                Draf ketikan di perangkat ini ({localDrafts.length}) yang belum disimpan:
              </p>
              <div className="flex flex-wrap gap-2">
                {localDrafts.map((d) => (
                  <button
                    key={d.scope}
                    type="button"
                    onClick={() => onNavigate(d.route)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/85 px-3 py-1 text-[11px] font-medium text-[#1d242c] hover:bg-white dark:bg-[#1c1f24] dark:text-zinc-200"
                  >
                    <span className="font-semibold">{d.label}</span>
                    <span className="text-[10px] text-[#5b646f] dark:text-zinc-400">({formatDraftTime(d.savedAt)})</span>
                    <ArrowRight className="h-3 w-3 opacity-60" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Top 4 KPI Bento Cards: 3-color Slate Ink + Emerald + Terracotta */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((item, idx) => {
          const Icon = item.icon;
          const accentTone =
            idx === 2
              ? 'bg-[#faefe6] text-[#c4713b] dark:bg-[#e39a62]/15 dark:text-[#e39a62]'
              : idx === 3
                ? 'bg-[#e6f4ed] text-[#1b7f52] dark:bg-[#34d399]/15 dark:text-[#34d399]'
                : 'bg-[#edeae2] text-[#1d242c] dark:bg-white/[0.08] dark:text-[#eceae4]';
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`group flex cursor-pointer flex-col justify-between rounded-2xl p-5 text-left transition-colors duration-150 ${
                item.hero
                  ? 'border border-[#1d242c] bg-[#1d242c] text-[#f9f8f4] hover:bg-[#27303a] dark:border-white/12 dark:bg-[#1e242d]'
                  : `${panelClass} hover:border-[#1d242c]/25 dark:hover:border-white/20`
              }`}
            >
              <div className="flex items-start justify-between">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    item.hero ? 'bg-[#34d399] text-[#111316]' : accentTone
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <ArrowUpRight
                  className={`h-4 w-4 transition-colors duration-150 ${
                    item.hero
                      ? 'text-[#e39a62]'
                      : 'text-[#5b646f] group-hover:text-[#1d242c] dark:group-hover:text-white'
                  }`}
                />
              </div>
              <div className="mt-5">
                <p className={`text-xs font-medium ${item.hero ? 'text-slate-300' : 'text-[#5b646f]'}`}>
                  {item.label}
                </p>
                <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-bold tabular-nums">
                  {item.value}
                </p>
                <p className={`mt-1 text-[11px] tabular-nums ${item.hero ? 'text-[#34d399]' : 'text-[#5b646f]'}`}>
                  {item.hint}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Row 2: Distribusi Data Ekosistem + Cluster Analytics (7) | Donut Komposisi (5) */}
      <div className="grid gap-4 xl:grid-cols-12">
        <section className={`rounded-2xl p-5 xl:col-span-7 ${panelClass}`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-bold">
                {chartMode === 'distribution'
                  ? 'Jumlah Data Website'
                  : chartMode === 'units'
                    ? 'Status Rumah per Klaster'
                    : 'Rata-rata Luas per Klaster'}
              </h2>
              <p className="text-xs text-[#5b646f] dark:text-zinc-300/65">
                {chartMode === 'distribution'
                  ? 'Ringkasan isi setiap bagian website saat ini.'
                  : chartMode === 'units'
                    ? 'Perbandingan rumah tersedia dan terjual.'
                    : 'Rata-rata luas bangunan (LB) dan tanah (LT) dalam m².'}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-black/[0.08] bg-[#f1efe9] p-0.5 text-xs dark:border-white/10 dark:bg-[#1c1f24]">
              {(
                [
                  ['distribution', 'Semua Data'],
                  ['units', 'Status Rumah'],
                  ['area', 'Luas m²'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setChartMode(key)}
                  className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors duration-150 ${
                    chartMode === key
                      ? 'bg-white text-[#111315] shadow-xs dark:bg-[#2c313a] dark:text-white'
                      : 'text-[#6b7280] hover:text-[#111315] dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[250px] w-full">
            {chartMode === 'distribution' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(18,20,23,0.03)' }}
                    content={<HairlineTooltip />}
                  />
                  <Bar
                    dataKey="total"
                    name="Total"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                  >
                    {distributionData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={
                          idx % 3 === 0
                            ? isDark ? '#eceae4' : '#1d242c'
                            : idx % 3 === 1
                              ? isDark ? '#34d399' : '#1b7f52'
                              : isDark ? '#e39a62' : '#c4713b'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : clusterChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#6b7280]">
                Belum ada data klaster.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={clusterChartData} barGap={6} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} />
                  <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(18,20,23,0.03)' }}
                    content={<HairlineTooltip unit={chartMode === 'area' ? ' m²' : ' unit'} />}
                  />
                  {chartMode === 'units' ? (
                    <>
                      <Bar
                        dataKey="Tersedia"
                        stackId="u"
                        fill={isDark ? '#e4e4e7' : '#121417'}
                        radius={[0, 0, 4, 4]}
                        maxBarSize={56}
                      />
                      <Bar
                        dataKey="Terjual"
                        stackId="u"
                        fill="#22c55e"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={56}
                      />
                    </>
                  ) : (
                    <>
                      <Bar
                        dataKey="Rata LB"
                        fill={isDark ? '#e4e4e7' : '#121417'}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={36}
                      />
                      <Bar
                        dataKey="Rata LT"
                        fill="#22c55e"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={36}
                      />
                    </>
                  )}
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {chartMode !== 'distribution' && (
            <div className="mt-3 flex flex-wrap items-center gap-5 border-t border-black/[0.06] pt-3 text-[11px] text-[#6b7280] dark:border-white/[0.06]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#121417] dark:bg-zinc-200" />
                {chartMode === 'units' ? 'Unit Tersedia' : 'Rata-rata LB (m²)'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#22c55e]" />
                {chartMode === 'units' ? 'Unit Terjual' : 'Rata-rata LT (m²)'}
              </span>
            </div>
          )}
        </section>

        <section className={`flex flex-col justify-between rounded-2xl p-5 xl:col-span-5 ${panelClass}`}>
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold">
              Isi Website Saat Ini
            </h2>
            <p className="text-xs text-[#5b646f] dark:text-zinc-300/65">
              Gambaran lengkap konten yang sudah terdaftar.
            </p>
          </div>

          <div className="relative mx-auto my-2 h-[176px] w-full max-w-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={compositionData.filter((d) => d.value > 0)}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={56}
                  outerRadius={78}
                  paddingAngle={2}
                  stroke="none"
                >
                  {compositionData
                    .filter((d) => d.value > 0)
                    .map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                </Pie>
                <Tooltip content={<HairlineTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-[family-name:var(--font-display)] text-2xl font-bold tabular-nums">
                {totalEntities}
              </span>
              <span className="text-[10px] text-[#5b646f]">total item</span>
            </div>
          </div>

          <div className="divide-y divide-black/[0.05] text-xs dark:divide-white/[0.06]">
            {compositionData.map((item) => {
              const pct = totalEntities > 0 ? Math.round((item.value / totalEntities) * 100) : 0;
              return (
                <div key={item.name} className="flex items-center justify-between py-1.5 tabular-nums">
                  <span className="flex items-center gap-2 text-[#374151] dark:text-zinc-300">
                    <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: item.color }} />
                    {item.name}
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-[11px] text-[#6b7280]">{pct}%</span>
                    <span className="w-6 text-right font-semibold">{item.value}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Row 3: 7-day Lead Trend + Dense Operational Table (5 + 7) */}
      <div className="grid gap-4 xl:grid-cols-12">
        <section className={`rounded-xl p-5 xl:col-span-5 ${panelClass}`}>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-bold">
                Pesan Masuk (7 Hari)
              </h2>
              <p className="text-xs text-[#5b646f] dark:text-zinc-300/65">
                Jumlah pesan pengunjung seminggu terakhir.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inquiries')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#16a34a] hover:underline dark:text-[#22c55e]"
            >
              Kelola <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="h-[170px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={inquiryTrendData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis dataKey="label" tick={axisTick} axisLine={false} tickLine={false} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<HairlineTooltip unit=" pesan" />} />
                <Area
                  type="monotone"
                  dataKey="total"
                  name="Pesan"
                  stroke={isDark ? '#e39a62' : '#c4713b'}
                  strokeWidth={2}
                  fill={isDark ? '#e39a62' : '#c4713b'}
                  fillOpacity={isDark ? 0.14 : 0.12}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-black/[0.06] pt-3 sm:grid-cols-4 dark:border-white/[0.06]">
            {STATUS_META.map((s) => (
              <div key={s.key} className="rounded-lg bg-[#f6f7f9] px-2.5 py-2 dark:bg-[#1c1f24]">
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="text-[10px] text-[#6b7280] dark:text-zinc-400">{s.label}</span>
                </div>
                <p className="mt-0.5 text-sm font-bold tabular-nums">{analytics?.[s.key] ?? 0}</p>
              </div>
            ))}
          </div>
        </section>

        <section className={`overflow-hidden rounded-xl xl:col-span-7 ${panelClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-5 py-3.5 dark:border-white/[0.07]">
            <div className="inline-flex rounded-lg border border-black/[0.08] bg-[#f6f7f9] p-0.5 text-xs dark:border-white/10 dark:bg-[#1c1f24]">
              {canReadInquiries && (
                <button
                  type="button"
                  onClick={() => setActivityTab('inquiries')}
                  className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors duration-150 ${
                    activityTab === 'inquiries'
                      ? 'bg-white text-[#111315] shadow-xs dark:bg-[#2c313a] dark:text-white'
                      : 'text-[#6b7280] hover:text-[#111315] dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  Pesan Masuk
                </button>
              )}
              {canReadAudit && (
                <button
                  type="button"
                  onClick={() => setActivityTab('audit')}
                  className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors duration-150 ${
                    activityTab === 'audit'
                      ? 'bg-white text-[#111315] shadow-xs dark:bg-[#2c313a] dark:text-white'
                      : 'text-[#6b7280] hover:text-[#111315] dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  Riwayat
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate(activityTab === 'inquiries' ? 'inquiries' : 'audit')}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#6b7280] hover:text-[#111315] dark:text-zinc-400 dark:hover:text-white"
            >
              Lihat semua <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="overflow-x-auto">
            {activityTab === 'inquiries' ? (
              stats?.recentInquiries?.length ? (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/[0.06] bg-[#fafbfc] text-[11px] text-[#6b7280] dark:border-white/[0.06] dark:bg-white/[0.02]">
                      <th className="px-5 py-2.5 font-medium">Pengirim</th>
                      <th className="px-4 py-2.5 font-medium">Minat</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-5 py-2.5 text-right font-medium">Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                    {stats.recentInquiries.map((inq) => (
                      <tr key={inq.id} className="transition-colors duration-100 hover:bg-[#f6f7f9] dark:hover:bg-white/[0.03]">
                        <td className="px-5 py-2.5">
                          <p className="font-semibold">{inq.name}</p>
                          <p className="max-w-[240px] truncate text-[11px] text-[#6b7280]">{inq.message}</p>
                        </td>
                        <td className="px-4 py-2.5 text-[#5b646f]">{inq.interest || '-'}</td>
                        <td className="px-4 py-2.5">
                          <StatusPill
                            label={STATUS_LABEL[inq.status] ?? inq.status}
                            tone={inq.status === 'new' ? 'amber' : inq.status === 'scheduled' ? 'green' : 'neutral'}
                          />
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-right text-[11px] tabular-nums text-[#6b7280]">
                          {formatDateTime(inq.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="px-5 py-14 text-center text-xs text-[#6b7280]">
                  Belum ada pesan pengunjung yang masuk.
                </p>
              )
            ) : stats?.recentAuditLogs?.length ? (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-black/[0.06] bg-[#fafbfc] text-[11px] text-[#6b7280] dark:border-white/[0.06] dark:bg-white/[0.02]">
                    <th className="px-5 py-2.5 font-medium">Aksi</th>
                    <th className="px-4 py-2.5 font-medium">Resource</th>
                    <th className="px-4 py-2.5 font-medium">Aktor</th>
                    <th className="px-5 py-2.5 text-right font-medium">Waktu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                  {stats.recentAuditLogs.map((log) => (
                    <tr key={log.id} className="transition-colors duration-100 hover:bg-[#f6f7f9] dark:hover:bg-white/[0.03]">
                      <td className="px-5 py-2.5 font-mono text-[11px] font-semibold">{log.action}</td>
                      <td className="px-4 py-2.5 text-[#6b7280]">
                        {log.resource_type}
                        {log.resource_id ? <span className="ml-1 font-mono text-[10px]">#{log.resource_id.slice(0, 6)}</span> : null}
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-[#6b7280]">{log.actor_type}</td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-right text-[11px] tabular-nums text-[#6b7280]">
                        {formatDateTime(log.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="px-5 py-14 text-center text-xs text-[#6b7280]">
                Belum ada riwayat operasi tercatat.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
