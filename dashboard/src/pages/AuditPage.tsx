import { Clock, History, RefreshCw, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminModal } from '../components/AdminModal';
import { PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, formatDateTime } from '../lib/api';
import type { AuditLogEntry, CursorPage, TrashItemRecord } from '../lib/types';

function actionTone(action: string): 'green' | 'amber' | 'rose' | 'neutral' {
  if (action.includes('reuse') || action.includes('lock') || action.includes('fail') || action.includes('delete') || action.includes('purge') || action.includes('rollback')) {
    return 'rose';
  }
  if (action.includes('login') || action.includes('publish') || action.includes('create') || action.includes('restore')) {
    return 'green';
  }
  if (action.includes('update') || action.includes('replace')) {
    return 'amber';
  }
  return 'neutral';
}

const ACTOR_LABEL: Record<string, string> = {
  user: 'Admin',
  api_key: 'Perangkat / Integrasi',
  system: 'Sistem Otomatis',
  anonymous: 'Pengunjung Website',
};

const RESOURCE_LABEL: Record<string, string> = {
  cluster: 'Klaster',
  cluster_gallery: 'Foto Galeri Klaster',
  unit: 'Tipe Rumah',
  article: 'Berita & Promo',
  facility: 'Fasilitas',
  brochure: 'Brosur PDF',
  video: 'Video',
  faq: 'Tanya Jawab',
  asset: 'Foto / File',
  model3d: 'Tur 3D',
  inquiry: 'Pesan Masuk',
  site_settings: 'Profil Situs',
  marketing_contact: 'Kontak Marketing',
  sync: 'Publikasi Website',
  sync_state: 'Publikasi Website',
  trash: 'Cache Sampah',
  user: 'Akun Admin',
  redirect: 'Pengalihan Alamat',
  destination: 'Destinasi',
  landmark: 'Landmark',
  handover: 'Serah Terima',
  estate_gallery: 'Galeri Kawasan',
  page_hero: 'Banner Halaman',
  map_pin: 'Pin Peta',
  page_section: 'Bagian Halaman',
};

const ACTION_LABEL: Record<string, string> = {
  'auth.login': 'Berhasil masuk dashboard',
  'auth.login_failed': 'Gagal masuk (email/sandi salah)',
  'auth.account_locked': 'Akun dikunci sementara (15 mnt)',
  'auth.logout': 'Keluar dari dashboard',
  'auth.refresh': 'Memperpanjang sesi otomatis',
  'auth.refresh_reuse': 'Peringatan keamanan sesi lama dipakai ulang',
  'media.presign_upload': 'Menyiapkan unggahan file',
  'media.complete_upload': 'File selesai diunggah & diperiksa',
  'media.delete': 'Menghapus file media',
  'content.cluster.create': 'Menambah klaster baru',
  'content.cluster.update': 'Mengubah data klaster',
  'content.cluster.delete': 'Menghapus klaster',
  'content.unit.create': 'Menambah tipe unit baru',
  'content.unit.update': 'Mengubah data tipe unit',
  'content.unit.delete': 'Menghapus tipe unit',
  'content.article.create': 'Menulis artikel baru',
  'content.article.update': 'Mengubah artikel',
  'content.article.delete': 'Menghapus artikel',
  'content.facility.create': 'Menambah fasilitas baru',
  'content.facility.update': 'Mengubah fasilitas',
  'content.facility.delete': 'Menghapus fasilitas',
  'content.brochure.upsert': 'Menyimpan brosur PDF',
  'content.brochure.delete': 'Menghapus brosur PDF',
  'content.video.upsert': 'Menyimpan video',
  'content.video.delete': 'Menghapus video',
  'content.faq.upsert': 'Menyimpan tanya jawab',
  'content.faq.delete': 'Menghapus tanya jawab',
  'content.site.update': 'Mengubah profil & kontak situs',
  'content.marketing.upsert': 'Menyimpan kontak marketing',
  'content.marketing.delete': 'Menghapus kontak marketing',
  'content.sync.publish': 'Menerbitkan perubahan ke website',
  'content.sync.rollback': 'Membatalkan perubahan (ROLL-BACK)',
  'content.trash.restore': 'Mengembalikan data dari cache 7 hari',
  'content.trash.purge': 'Menghapus permanen dari cache',
  'inquiry.create': 'Pesan baru dari pengunjung',
  'inquiry.update': 'Memperbarui status/catatan pesan',
  'models3d.create': 'Menambah model 3D baru',
  'models3d.update': 'Mengubah data model 3D',
  'models3d.publish': 'Menerbitkan model 3D ke website',
  'models3d.unpublish': 'Mengembalikan model 3D ke draf',
  'models3d.delete': 'Menghapus model 3D',
  'models3d.rooms_update': 'Mengubah titik kamera ruangan 3D',
};

function describeAction(action: string): string {
  if (ACTION_LABEL[action]) return ACTION_LABEL[action];
  const readable = action.replace(/[._]/g, ' ');
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

function formatRemaining(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Segera terhapus';
  const totalHours = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days >= 1) return `${days} hari ${hours} jam lagi`;
  const mins = Math.max(1, Math.floor((diffMs % 3_600_000) / 60_000));
  return hours >= 1 ? `${hours} jam ${mins} mnt lagi` : `${mins} mnt lagi`;
}

export function AuditPage() {
  const { showToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card } = useAdminTheme();
  const canWrite = hasPermission('content:write');

  const [tab, setTab] = useState<'logs' | 'trash'>(() => {
    try {
      const saved = sessionStorage.getItem('tki_audit_tab');
      if (saved === 'trash') {
        sessionStorage.removeItem('tki_audit_tab');
        return 'trash';
      }
    } catch {
      // ignore storage errors
    }
    return 'logs';
  });

  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [trash, setTrash] = useState<TrashItemRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadLogs = useCallback(
    async (cursor?: string | null) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: '25' });
        if (debouncedQuery) params.set('q', debouncedQuery);
        if (cursor) params.set('cursor', cursor);
        const page = await apiFetch<CursorPage<AuditLogEntry>>(`/api/v1/admin/audit-logs?${params.toString()}`);
        setEntries((prev) => (cursor ? [...prev, ...page.items] : page.items));
        setNextCursor(page.next_cursor);
        setHasMore(page.has_more);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat riwayat aktivitas.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [debouncedQuery, showToast],
  );

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      const items = await apiFetch<TrashItemRecord[]>('/api/v1/admin/trash');
      setTrash(items);
    } catch {
      // Keep UI clean if permission differs.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs(null);
    void loadTrash();
  }, [loadLogs, loadTrash]);

  const handleRestore = async (item: TrashItemRecord) => {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/v1/admin/trash/${item.id}/restore`, { method: 'POST', body: '{}' });
      showToast(`${item.display_name} berhasil dikembalikan ke website.`);
      await Promise.all([loadTrash(), loadLogs(null), refreshStats()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengembalikan data.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handlePurge = async (item: TrashItemRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus Permanen',
      title: `Hapus permanen "${item.display_name}"?`,
      description: 'Data ini tidak dapat dikembalikan lagi setelah dihapus permanen.',
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      await apiFetch(`/api/v1/admin/trash/${item.id}`, { method: 'DELETE' });
      showToast(`${item.display_name} dihapus permanen.`, 'info');
      await Promise.all([loadTrash(), loadLogs(null)]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus permanen.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const filteredTrash = trash.filter((t) => {
    if (!debouncedQuery) return true;
    const q = debouncedQuery.toLowerCase();
    return (
      t.display_name.toLowerCase().includes(q) ||
      (RESOURCE_LABEL[t.entity_type] ?? t.entity_type).toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Riwayat Aktivitas"
        description="Catatan aktivitas admin serta cache pemulihan (Undo) data yang dihapus selama 7 hari."
        countLabel={tab === 'logs' ? `${entries.length} catatan` : `${trash.length} bisa dipulihkan`}
      />

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`tki-clay-btn inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-5 text-xs font-bold transition ${
            tab === 'logs'
              ? 'bg-tki-ink text-white dark:bg-white dark:text-tki-ink'
              : 'tki-clay bg-white text-tki-ink hover:bg-tki-tint dark:bg-tki-elev-1 dark:text-slate-200'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Log Aktivitas
        </button>
        <button
          type="button"
          onClick={() => setTab('trash')}
          className={`tki-clay-btn inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-5 text-xs font-bold transition ${
            tab === 'trash'
              ? 'bg-tki-ink text-white dark:bg-white dark:text-tki-ink'
              : 'tki-clay bg-white text-tki-ink hover:bg-tki-tint dark:bg-tki-elev-1 dark:text-slate-200'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Pulihkan Data (7 Hari)
          {trash.length > 0 && (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-[#1c1917]">
              {trash.length}
            </span>
          )}
        </button>
      </div>

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={tab === 'logs' ? 'Cari aktivitas, bagian, atau kode laporan...' : 'Cari data yang baru dihapus...'}
        rightExtra={
          <button
            type="button"
            onClick={() => void (tab === 'logs' ? loadLogs(null) : loadTrash())}
            className="tki-clay-pill inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-tki-ink hover:bg-tki-tint dark:bg-tki-elev-1 dark:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        }
      />

      {tab === 'trash' ? (
        <div className={`overflow-x-auto rounded-[28px] p-2 ${card}`}>
          {filteredTrash.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 p-12 text-center text-xs text-tki-muted">
              <Clock className="h-6 w-6 text-tki-accent" />
              <p className="font-semibold text-tki-ink dark:text-white">Cache pemulihan kosong</p>
              <p>Data yang dihapus akan tersimpan di sini selama 7 hari sebelum terhapus permanen.</p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-tki-ink/[0.06] text-[11px] text-tki-muted dark:border-white/[0.06]">
                  <th className="px-4 py-3 font-semibold">Nama Data</th>
                  <th className="px-4 py-3 font-semibold">Jenis</th>
                  <th className="px-4 py-3 font-semibold">Dihapus Pada</th>
                  <th className="px-4 py-3 font-semibold">Sisa Waktu</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tki-ink/[0.05] dark:divide-white/[0.05]">
                {filteredTrash.map((item) => (
                  <tr key={item.id} className="hover:bg-[#f1f5f9]/60 dark:hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-bold text-tki-ink dark:text-white">
                      {item.display_name}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill label={RESOURCE_LABEL[item.entity_type] ?? item.entity_type} tone="amber" />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-tki-muted">
                      {formatDateTime(item.deleted_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                        <Clock className="h-3 w-3" />
                        {formatRemaining(item.expires_at)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {canWrite && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleRestore(item)}
                            className="tki-clay-btn inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Pulihkan
                          </button>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handlePurge(item)}
                            title="Hapus permanen sekarang"
                            className="inline-flex cursor-pointer items-center justify-center rounded-full bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 disabled:opacity-50 dark:bg-rose-500/15 dark:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <>
          <div className={`overflow-x-auto rounded-[28px] p-2 ${card}`}>
            {entries.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 p-12 text-center text-xs text-tki-muted">
                <ShieldCheck className="h-6 w-6 text-tki-accent" />
                <p>Belum ada catatan aktivitas yang cocok.</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-tki-ink/[0.06] text-[11px] text-tki-muted dark:border-white/[0.06]">
                    <th className="px-4 py-3 font-semibold">Waktu</th>
                    <th className="px-4 py-3 font-semibold">Kejadian</th>
                    <th className="px-4 py-3 font-semibold">Bagian</th>
                    <th className="px-4 py-3 font-semibold">Oleh</th>
                    <th className="px-4 py-3 font-semibold">Kode Laporan</th>
                    <th className="px-4 py-3 font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-tki-ink/[0.05] dark:divide-white/[0.05]">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#f1f5f9]/60 dark:hover:bg-white/[0.02]">
                      <td className="whitespace-nowrap px-4 py-3 text-tki-muted">{formatDateTime(entry.created_at)}</td>
                      <td className="px-4 py-3">
                        <StatusPill label={describeAction(entry.action)} tone={actionTone(entry.action)} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold">{RESOURCE_LABEL[entry.resource_type] ?? entry.resource_type}</span>
                        {entry.resource_id && (
                          <span className="ml-1.5 font-mono text-[10px] text-tki-muted">#{entry.resource_id.slice(0, 8)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-tki-muted">
                        {ACTOR_LABEL[entry.actor_type] ?? entry.actor_type}
                        {entry.actor_id ? ` · ${entry.actor_id.slice(0, 8)}` : ''}
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-tki-muted">
                        {entry.request_id ? entry.request_id.slice(0, 12) : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelected(entry)}
                          className="cursor-pointer rounded-md border border-black/10 bg-[#f6f7f9] px-2.5 py-1 text-[11px] font-semibold text-tki-ink hover:bg-[#e8eaee] dark:border-white/12 dark:bg-white/[0.06] dark:text-white"
                        >
                          Lihat
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {hasMore && nextCursor && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => void loadLogs(nextCursor)}
                disabled={loading}
                className="tki-clay-btn cursor-pointer rounded-full bg-tki-ink px-6 py-2.5 text-xs font-semibold text-white hover:bg-tki-ink-hover disabled:opacity-50 dark:bg-white dark:text-tki-ink"
              >
                {loading ? 'Memuat...' : 'Muat lebih banyak'}
              </button>
            </div>
          )}
        </>
      )}

      <AdminModal
        open={selected !== null}
        title={selected ? `Detail · ${describeAction(selected.action)}` : 'Detail Aktivitas'}
        subtitle={selected ? formatDateTime(selected.created_at) : undefined}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f1f5f9] p-3 dark:bg-white/[0.04]">
              <div><span className="text-tki-muted">Bagian:</span> <strong>{RESOURCE_LABEL[selected.resource_type] ?? selected.resource_type}</strong></div>
              <div><span className="text-tki-muted">Dilakukan oleh:</span> <strong>{ACTOR_LABEL[selected.actor_type] ?? selected.actor_type}</strong></div>
              <div className="col-span-2"><span className="text-tki-muted">Kode teknis (untuk developer):</span> <code className="font-mono">{selected.action}</code></div>
              <div className="col-span-2"><span className="text-tki-muted">Kode laporan (kirim jika ada kendala):</span> <code className="font-mono">{selected.request_id ?? '-'}</code></div>
            </div>
            <div>
              <p className="mb-1 text-[11px] font-semibold text-tki-muted">Ringkasan Data</p>
              <pre className="max-h-72 overflow-auto rounded-xl border border-black/10 bg-[#fafbfc] p-3 font-mono text-[11px] dark:border-white/10 dark:bg-tki-shell">
                {JSON.stringify(selected.summary, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminModal>
    </div>
  );
}
