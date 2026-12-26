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
  api_key: 'Perangkat/API',
  system: 'Sistem',
  anonymous: 'Pengunjung',
};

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
        searchPlaceholder="Cari aksi, data, atau request ID..."
        rightExtra={
          <button
            type="button"
            onClick={() => void load(null)}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-[#1d242c] shadow-[0_4px_18px_rgba(18,20,23,0.03)] hover:bg-[#eff1f4] dark:bg-[#181b20] dark:text-[#eceae4]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        }
      />

      <div className={`overflow-x-auto rounded-[28px] p-2 ${card}`}>
        {entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-12 text-center text-xs text-[#5b646f]">
            <ShieldCheck className="h-6 w-6 text-[#1b7f52]" />
            <p>Belum ada catatan aktivitas yang cocok.</p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1d242c]/[0.06] text-[11px] text-[#5b646f] dark:border-white/[0.06]">
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Aksi</th>
                <th className="px-4 py-3 font-semibold">Bagian</th>
                <th className="px-4 py-3 font-semibold">Pelaku</th>
                <th className="px-4 py-3 font-semibold">Request ID</th>
                <th className="px-4 py-3 font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1d242c]/[0.05] dark:divide-white/[0.05]">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#f1efe9]/60 dark:hover:bg-white/[0.02]">
                  <td className="whitespace-nowrap px-4 py-3 text-[#5b646f]">{formatDateTime(entry.created_at)}</td>
                  <td className="px-4 py-3">
                    <StatusPill label={entry.action} tone={actionTone(entry.action)} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold">{entry.resource_type}</span>
                    {entry.resource_id && (
                      <span className="ml-1.5 font-mono text-[10px] text-[#5b646f]">{entry.resource_id.slice(0, 8)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-[#5b646f]">
                    {ACTOR_LABEL[entry.actor_type] ?? entry.actor_type}
                    {entry.actor_id ? ` · ${entry.actor_id.slice(0, 8)}` : ''}
                  </td>
                  <td className="px-4 py-3 font-mono text-[10px] text-[#5b646f]">
                    {entry.request_id ? entry.request_id.slice(0, 12) : '-'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setSelected(entry)}
                      className="cursor-pointer rounded-md border border-black/10 bg-[#f6f7f9] px-2.5 py-1 text-[11px] font-semibold text-[#1d242c] hover:bg-[#e8eaee] dark:border-white/12 dark:bg-white/[0.06] dark:text-[#eceae4]"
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
            className="cursor-pointer rounded-full bg-[#1d242c] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#27303a] disabled:opacity-50 dark:bg-[#eceae4] dark:text-[#1d242c] dark:hover:bg-white"
          >
            {loading ? 'Memuat...' : 'Muat lebih banyak'}
          </button>
        </div>
      )}

      <AdminModal
        open={selected !== null}
        title={selected ? `Detail Aktivitas · ${selected.action}` : 'Detail Aktivitas'}
        subtitle={selected ? formatDateTime(selected.created_at) : undefined}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f1efe9] p-3 dark:bg-white/[0.04]">
              <div><span className="text-[#5b646f]">Bagian:</span> <strong>{selected.resource_type}</strong></div>
              <div><span className="text-[#5b646f]">Pelaku:</span> <strong>{ACTOR_LABEL[selected.actor_type] ?? selected.actor_type}</strong></div>
              <div className="col-span-2"><span className="text-[#5b646f]">Resource ID:</span> <code className="font-mono">{selected.resource_id ?? '-'}</code></div>
              <div className="col-span-2"><span className="text-[#5b646f]">Request ID:</span> <code className="font-mono">{selected.request_id ?? '-'}</code></div>
            </div>
            <div>
              <p className="mb-1 text-[11px] font-semibold text-[#5b646f]">Ringkasan Data</p>
              <pre className="max-h-72 overflow-auto rounded-xl border border-black/10 bg-[#fafbfc] p-3 font-mono text-[11px] dark:border-white/10 dark:bg-[#111316]">
                {JSON.stringify(selected.summary, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </AdminModal>
    </div>
  );
}
