import { Edit3, Mail, MessageSquareText, Phone } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AdminModal } from '../components/AdminModal';
import { PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { DraftStatusBar } from '../components/DraftBanner';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, formatDateTime } from '../lib/api';
import { clearDraft, loadDraft, useAutoSaveDraft } from '../lib/use-draft';
import type { CursorPage, InquiryRecord, UserBrief } from '../lib/types';

interface InquiryDraft {
  status: InquiryRecord['status'];
  assignedTo: string;
  notes: string;
}

const STATUS_TONE: Record<InquiryRecord['status'], 'amber' | 'neutral' | 'green'> = {
  new: 'amber',
  contacted: 'neutral',
  scheduled: 'green',
  closed: 'neutral',
};

const STATUS_LABEL: Record<InquiryRecord['status'], string> = {
  new: 'Baru',
  contacted: 'Dihubungi',
  scheduled: 'Terjadwal',
  closed: 'Selesai',
};

const REQUEST_LABEL: Record<string, string> = {
  visit: 'Jadwal kunjungan',
  brochure: 'Brosur & info harga',
  info: 'Pertanyaan umum',
  call: 'Minta dihubungi',
};

export function InquiriesPage() {
  const { showToast, refreshStats, hasPermission } = useAdmin();
  const { card, input, label } = useAdminTheme();
  const canWrite = hasPermission('inquiries:write');

  const [items, setItems] = useState<InquiryRecord[]>([]);
  const [users, setUsers] = useState<UserBrief[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<InquiryRecord | null>(null);
  const [status, setStatus] = useState<InquiryRecord['status']>('new');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [pendingDraft, setPendingDraft] = useState<{ savedAt: string; data: InquiryDraft } | null>(null);

  const draftScope = editing ? `inquiry:${editing.id}` : 'inquiry:none';
  const currentDraft = useMemo<InquiryDraft>(() => ({ status, assignedTo, notes }), [status, assignedTo, notes]);
  useAutoSaveDraft({
    enabled: editing !== null && pendingDraft === null,
    scope: draftScope,
    data: currentDraft,
    hasContent: Boolean(notes.trim() || assignedTo || (editing && status !== editing.status)),
    onSaved: setDraftSavedAt,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!canWrite) return;
    apiFetch<UserBrief[]>('/api/v1/admin/users')
      .then(setUsers)
      .catch(() => setUsers([]));
  }, [canWrite]);

  const load = useCallback(
    async (cursor?: string | null) => {
      try {
        const params = new URLSearchParams({ limit: '25' });
        if (tab !== 'all') params.set('status', tab);
        if (debouncedQuery) params.set('q', debouncedQuery);
        if (cursor) params.set('cursor', cursor);
        const page = await apiFetch<CursorPage<InquiryRecord>>(`/api/v1/admin/inquiries?${params.toString()}`);
        setItems((prev) => (cursor ? [...prev, ...page.items] : page.items));
        setNextCursor(page.next_cursor);
        setHasMore(page.has_more);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat pesan masuk.', 'error');
      }
    },
    [tab, debouncedQuery, showToast],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  const openEdit = (inq: InquiryRecord) => {
    setEditing(inq);
    setStatus(inq.status);
    setAssignedTo(inq.assigned_to ?? '');
    setNotes(inq.notes ?? '');
    const saved = loadDraft<InquiryDraft>(`inquiry:${inq.id}`);
    setPendingDraft(saved);
    setDraftSavedAt(null);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const updated = await apiFetch<InquiryRecord>(`/api/v1/admin/inquiries/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          assigned_to: assignedTo ? assignedTo : null,
          notes: notes.trim(),
        }),
      });
      clearDraft(`inquiry:${editing.id}`);
      setPendingDraft(null);
      setDraftSavedAt(null);
      setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      showToast('Status prospek diperbarui.');
      setEditing(null);
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui prospek.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const userName = (id: string | null) => {
    if (!id) return null;
    return users.find((u) => u.id === id)?.full_name ?? id.slice(0, 8);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pesan & Prospek"
        description="Tindak lanjuti permintaan jadwal survei dan pertanyaan pengunjung dari form publik."
        countLabel={`${items.length} dimuat`}
      />

      <SearchFilterBar
        activeTab={tab}
        onTabChange={setTab}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama, email, telepon, atau pesan..."
        tabs={[
          { key: 'all', label: 'Semua' },
          { key: 'new', label: 'Baru' },
          { key: 'contacted', label: 'Dihubungi' },
          { key: 'scheduled', label: 'Terjadwal' },
          { key: 'closed', label: 'Selesai' },
        ]}
      />

      <div className={`divide-y divide-[#0f172a]/[0.06] overflow-hidden rounded-[28px] dark:divide-white/[0.06] ${card}`}>
        {items.length === 0 ? (
          <p className="p-10 text-center text-xs text-[#526072]">Belum ada pesan yang cocok dengan filter.</p>
        ) : (
          items.map((inq) => (
            <div key={inq.id} className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-start">
              <div className="flex min-w-0 items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#eff6ff] text-[#2563eb] dark:bg-[#38bdf8]/15 dark:text-[#38bdf8]">
                  <MessageSquareText className="h-4 w-4" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold">{inq.name}</h3>
                    <StatusPill label={STATUS_LABEL[inq.status] ?? inq.status} tone={STATUS_TONE[inq.status] ?? 'neutral'} />
                    {inq.interest && <StatusPill label={inq.interest} tone="neutral" />}
                    {inq.request && <StatusPill label={REQUEST_LABEL[inq.request] ?? inq.request} tone="green" />}
                    {inq.assigned_to && <StatusPill label={`PIC: ${userName(inq.assigned_to)}`} tone="neutral" />}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#526072]">
                    {inq.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3" /> {inq.phone}
                      </span>
                    )}
                    {inq.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3" /> {inq.email}
                      </span>
                    )}
                    <span>{formatDateTime(inq.created_at)}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#0f172a] dark:text-zinc-200/85">{inq.message}</p>
                  {inq.notes && (
                    <p className="rounded-xl bg-[#f1f5f9] px-3 py-1.5 text-[11px] text-[#526072] dark:bg-white/[0.05]">
                      <strong className="text-[#0f172a] dark:text-white">Catatan internal:</strong> {inq.notes}
                    </p>
                  )}
                </div>
              </div>

              {canWrite && (
                <button
                  type="button"
                  onClick={() => openEdit(inq)}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-full bg-[#eff6ff] px-3.5 py-2 text-xs font-semibold text-[#1d4ed8] transition hover:bg-[#d5eddf] dark:bg-white/10 dark:text-white"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Tindak Lanjut
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {hasMore && nextCursor && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void load(nextCursor)}
            className="cursor-pointer rounded-full bg-[#0f172a] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#1e293b] dark:bg-[#f8fafc] dark:text-[#0f172a] dark:hover:bg-white"
          >
            Muat lebih banyak
          </button>
        </div>
      )}

      <AdminModal
        open={editing !== null}
        title={editing ? `Tindak Lanjut · ${editing.name}` : 'Tindak Lanjut'}
        subtitle="Perbarui status prospek, penanggung jawab, dan catatan internal tim."
        busy={saving}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <form onSubmit={(e) => void save(e)} className="space-y-4">
            <DraftStatusBar
              savedAt={draftSavedAt}
              pendingRestoreAt={pendingDraft?.savedAt ?? null}
              onRestore={() => {
                if (!pendingDraft) return;
                setStatus(pendingDraft.data.status);
                setAssignedTo(pendingDraft.data.assignedTo);
                setNotes(pendingDraft.data.notes);
                setDraftSavedAt(pendingDraft.savedAt);
                setPendingDraft(null);
              }}
              onDiscard={() => {
                clearDraft(draftScope);
                setPendingDraft(null);
                setDraftSavedAt(null);
              }}
            />
            <div className="rounded-2xl bg-[#f1f5f9] p-3.5 text-xs dark:bg-white/[0.04]">
              <p className="font-semibold text-[#0f172a] dark:text-white">{editing.message}</p>
              <p className="mt-1 text-[11px] text-[#526072]">
                Persetujuan privasi: {formatDateTime(editing.consent_at)}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={label}>Status</label>
                <select
                  className={input}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as InquiryRecord['status'])}
                >
                  <option value="new">Baru</option>
                  <option value="contacted">Dihubungi</option>
                  <option value="scheduled">Terjadwal</option>
                  <option value="closed">Selesai</option>
                </select>
              </div>
              <div>
                <label className={label}>Penanggung Jawab (PIC)</label>
                <select
                  className={input}
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                >
                  <option value="">Belum ditugaskan</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className={label}>Catatan Internal</label>
              <textarea
                className={input}
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Mis. Sudah dijadwalkan survei Sabtu pukul 10.00 WIB..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditing(null)}
                className="cursor-pointer rounded-full bg-[#f1f5f9] px-4 py-2 text-xs font-semibold text-[#0f172a] dark:bg-white/10 dark:text-[#f8fafc]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="cursor-pointer rounded-full bg-[#0f172a] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#f8fafc] dark:text-[#0f172a]"
              >
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        )}
      </AdminModal>
    </div>
  );
}
