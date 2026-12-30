import { RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminModal } from '../components/AdminModal';
import { PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, formatDateTime } from '../lib/api';
import type { AuditLogEntry, CursorPage } from '../lib/types';

function actionTone(action: string): 'green' | 'amber' | 'rose' | 'neutral' {
  if (action.includes('reuse') || action.includes('lock') || action.includes('fail') || action.includes('delete')) {
    return 'rose';
  }
  if (action.includes('login') || action.includes('publish') || action.includes('create')) {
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

export function AuditPage() {
  const { showToast } = useAdmin();
  const { card } = useAdminTheme();

  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(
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

  useEffect(() => {
    void load(null);
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Riwayat Aktivitas"
        description="Catatan setiap perubahan data, upload file, dan aktivitas login admin."
        countLabel={`${entries.length} catatan`}
      />

      <SearchFilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari aktivitas, bagian, atau kode laporan..."
        rightExtra={
          <button
            type="button"
            onClick={() => void load(null)}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-[#0f172a] shadow-[0_4px_18px_rgba(18,20,23,0.03)] hover:bg-[#eff1f4] dark:bg-[#11161e] dark:text-[#f8fafc]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        }
      />

      <div className={`overflow-x-auto rounded-[28px] p-2 ${card}`}>
        {entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-12 text-center text-xs text-[#526072]">
            <ShieldCheck className="h-6 w-6 text-[#2563eb]" />
            <p>Belum ada catatan aktivitas yang cocok.</p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#0f172a]/[0.06] text-[11px] text-[#526072] dark:border-white/[0.06]">
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Kejadian</th>
                <th className="px-4 py-3 font-semibold">Bagian</th>
                <th className="px-4 py-3 font-semibold">Oleh</th>
                <th className="px-4 py-3 font-semibold">Kode Laporan</th>
                <th className="px-4 py-3 font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0f172a]/[0.05] dark:divide-white/[0.05]">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#f1f5f9]/60 dark:hover:bg-white/[0.02]">
                  <td className="whitespace-nowrap px-4 py-3 text-[#526072]">{formatDateTime(entry.created_at)}</td>
                  <td className="px-4 py-3">
                    <StatusPill label={describeAction(entry.action)} tone={actionTone(entry.action)} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold">{RESOURCE_LABEL[entry.resource_type] ?? entry.resource_type}</span>
                    {entry.resource_id && (
                      <span className="ml-1.5 font-mono text-[10px] text-[#526072]">#{entry.resource_id.slice(0, 8)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[#526072]">
                    {ACTOR_LABEL[entry.actor_type] ?? entry.actor_type}
                    {entry.actor_id ? ` · ${entry.actor_id.slice(0, 8)}` : ''}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-[#526072]">
                    {entry.request_id ? entry.request_id.slice(0, 12) : '-'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setSelected(entry)}
                      className="cursor-pointer rounded-md border border-black/10 bg-[#f6f7f9] px-2.5 py-1 text-[11px] font-semibold text-[#0f172a] hover:bg-[#e8eaee] dark:border-white/12 dark:bg-white/[0.06] dark:text-[#f8fafc]"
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
            onClick={() => void load(nextCursor)}
            disabled={loading}
            className="cursor-pointer rounded-full bg-[#0f172a] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#1e293b] disabled:opacity-50 dark:bg-[#f8fafc] dark:text-[#0f172a] dark:hover:bg-white"
          >
            {loading ? 'Memuat...' : 'Muat lebih banyak'}
          </button>
        </div>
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
              <div><span className="text-[#526072]">Bagian:</span> <strong>{RESOURCE_LABEL[selected.resource_type] ?? selected.resource_type}</strong></div>
              <div><span className="text-[#526072]">Dilakukan oleh:</span> <strong>{ACTOR_LABEL[selected.actor_type] ?? selected.actor_type}</strong></div>
              <div className="col-span-2"><span className="text-[#526072]">Kode teknis (untuk developer):</span> <code className="font-mono">{selected.action}</code></div>
              <div className="col-span-2"><span className="text-[#526072]">Kode laporan (kirim jika ada kendala):</span> <code className="font-mono">{selected.request_id ?? '-'}</code></div>
            </div>
            <div>
              <p className="mb-1 text-[11px] font-semibold text-[#526072]">Ringkasan Data</p>
              <pre className="max-h-72 overflow-auto rounded-xl border border-black/10 bg-[#fafbfc] p-3 font-mono text-[11px] dark:border-white/10 dark:bg-[#090d12]">
                {JSON.stringify(selected.summary, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminModal>
    </div>
  );
}
