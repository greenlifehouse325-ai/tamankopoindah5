import {
  Box,
  Check,
  Copy,
  Download,
  FileBox,
  FileText,
  Film,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  PackageCheck,
  RefreshCw,
  Trash2,
  Undo2,
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import type { RouteKey } from '../components/AdminShell';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, assetPublicUrl, formatBytes, formatDateTime } from '../lib/api';
import {
  ASSET_FORMAT_META,
  toFriendlyErrorMessage,
  validateUploadFileClient,
} from '../lib/error-messages';
import type { AssetKind, AssetRecord, CursorPage, PresignUploadResponse } from '../lib/types';

interface KindChoice {
  value: AssetKind;
  title: string;
  desc: string;
  icon: typeof ImageIcon;
}

const KIND_CHOICES: KindChoice[] = [
  { value: 'image', title: 'Foto / Galeri', desc: 'WebP, PNG, JPG, AVIF', icon: ImageIcon },
  { value: 'hero', title: 'Banner Hero', desc: 'WebP, PNG, JPG, AVIF', icon: ImageIcon },
  { value: 'floorplan', title: 'Denah Unit', desc: 'Gambar denah lantai', icon: ImageIcon },
  { value: 'pdf', title: 'Brosur PDF', desc: 'Dokumen PDF publik', icon: FileText },
  { value: 'video', title: 'Video', desc: 'MP4, WebM, MOV', icon: Film },
  { value: 'model3d_mesh', title: 'Mesh 3D', desc: 'File .bin / .glb / .gltf', icon: Box },
  { value: 'model3d_packed', title: 'Mesh 3D Ringan', desc: 'File .packed.bin / .gz', icon: PackageCheck },
  { value: 'model3d_texture', title: 'Tekstur 3D', desc: 'Lightmap / mood WebP', icon: ImageIcon },
];

const KIND_LABEL: Record<string, string> = {
  image: 'Foto',
  hero: 'Hero',
  floorplan: 'Denah',
  pdf: 'PDF',
  video: 'Video',
  model3d_mesh: 'Mesh 3D',
  model3d_packed: 'Mesh Ringan',
  model3d_texture: 'Tekstur 3D',
  cctv_clip: 'Klip CCTV',
  other: 'Lainnya',
};

const STATUS_LABEL: Record<string, string> = {
  active: 'Aktif',
  pending: 'Menunggu verifikasi',
  archived: 'Diarsipkan',
};

type UploadStage = 'idle' | 'presign' | 'put' | 'verify' | 'done';

function inferMime(file: File): string {
  // Strip optional MIME parameters (e.g. `; charset=utf-8`) so S3 SigV4 Content-Type matches presign.
  const normalized = file.type.split(';')[0].trim().toLowerCase();
  if (normalized) return normalized;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.gltf')) return 'model/gltf+json';
  if (lower.endsWith('.gz')) return 'application/gzip';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return 'application/octet-stream';
}

export function MediaPage({ onNavigate }: { onNavigate?: (route: RouteKey) => void }) {
  const { showToast, confirmAction, refreshStats, hasPermission } = useAdmin();
  const { card } = useAdminTheme();
  const canWrite = hasPermission('media:write');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [kind, setKind] = useState<AssetKind>('image');
  const [file, setFile] = useState<File | null>(null);
  const [prevFileState, setPrevFileState] = useState<{ kind: AssetKind; file: File } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [stage, setStage] = useState<UploadStage>('idle');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const load = useCallback(
    async (cursor?: string | null) => {
      try {
        const params = new URLSearchParams({ limit: '50' });
        if (tab !== 'all') params.set('kind', tab);
        if (debouncedQuery) params.set('q', debouncedQuery);
        if (cursor) params.set('cursor', cursor);
        const page = await apiFetch<CursorPage<AssetRecord>>(`/api/v1/admin/media?${params.toString()}`);
        setAssets((prev) => (cursor ? [...prev, ...page.items] : page.items));
        setNextCursor(page.next_cursor);
        setHasMore(page.has_more);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat pustaka media.', 'error');
      }
    },
    [tab, debouncedQuery, showToast],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  const activeChoice = KIND_CHOICES.find((c) => c.value === kind) ?? KIND_CHOICES[0];
  const uploading = stage === 'presign' || stage === 'put' || stage === 'verify';

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      const validationErr = validateUploadFileClient(kind, dropped, inferMime(dropped));
      if (validationErr) {
        if (file) setPrevFileState({ kind, file });
        setFile(null);
        setStage('idle');
        showToast(validationErr, 'error');
        return;
      }
      if (file) setPrevFileState({ kind, file });
      setFile(dropped);
      setStage('idle');
    }
  };

  const handleUpload = async () => {
    if (!file) {
      showToast('Pilih file terlebih dahulu.', 'error');
      return;
    }
    const mimeType = inferMime(file);
    const validationErr = validateUploadFileClient(kind, file, mimeType);
    if (validationErr) {
      showToast(validationErr, 'error');
      return;
    }
    try {
      setStage('presign');
      const presign = await apiFetch<PresignUploadResponse>('/api/v1/admin/media/presign-upload', {
        method: 'POST',
        body: JSON.stringify({
          kind,
          filename: file.name,
          mime_type: mimeType,
          size_bytes: file.size,
        }),
      });

      const uploadUrl = presign.upload_url;
      if (!(uploadUrl.startsWith('https://') || uploadUrl.startsWith('http://') || uploadUrl.startsWith('/'))) {
        throw new Error('Skema URL upload tidak diizinkan.');
      }

      setStage('put');
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Upload ke storage gagal (HTTP ${putRes.status}).`);
      }

      setStage('verify');
      await apiFetch(`/api/v1/admin/media/${presign.asset.id}/complete`, {
        method: 'POST',
        body: '{}',
      });

      setStage('done');
      showToast(`"${file.name}" berhasil diunggah dan diverifikasi.`);
      setFile(null);
      await load(null);
      void refreshStats();
      window.setTimeout(() => setStage('idle'), 2000);
    } catch (err) {
      setStage('idle');
      showToast(
        err instanceof Error ? toFriendlyErrorMessage(err.message) : 'File belum berhasil diunggah. Silakan coba lagi.',
        'error',
      );
    }
  };

  const handleRetryVerify = async (asset: AssetRecord) => {
    try {
      await apiFetch(`/api/v1/admin/media/${asset.id}/complete`, { method: 'POST', body: '{}' });
      showToast(`"${asset.original_filename}" berhasil diverifikasi.`);
      await load(null);
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Verifikasi ulang gagal.', 'error');
    }
  };

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      showToast('ID aset disalin.');
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      showToast('Gagal menyalin ID.', 'error');
    }
  };

  const handleDownload = async (asset: AssetRecord) => {
    try {
      const res = await apiFetch<{ download_url: string }>(`/api/v1/admin/media/${asset.id}/download-url`);
      const url = res.download_url;
      if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('/')) {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        throw new Error('Skema URL unduhan tidak diizinkan.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat tautan unduh.', 'error');
    }
  };

  const handleDelete = async (asset: AssetRecord) => {
    const ok = await confirmAction({
      badgeText: 'Hapus File',
      title: `Hapus "${asset.original_filename}"?`,
      description: 'File akan diarsipkan dan dihapus dari akses publik.',
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/media/${asset.id}`, { method: 'DELETE' });
      showToast('File dihapus.');
      await load(null);
      void refreshStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus file.', 'error');
    }
  };

  const uploadStepLabel: Record<UploadStage, string> = {
    idle: 'Upload & Verifikasi',
    presign: 'Menyiapkan tautan upload...',
    put: 'Mengirim file ke storage...',
    verify: 'Memverifikasi format file...',
    done: 'Selesai!',
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Foto & File"
        description="Pilih jenis file, tarik & lepas ke kotak unggah, dan langsung tersimpan rapi."
        countLabel={`${assets.length} file dimuat`}
      />

      {canWrite && (
        <section className={`rounded-2xl p-5 sm:p-6 ${card}`}>
          <div className="space-y-5">
            <div>
              <p className="mb-2.5 flex items-center gap-2 text-xs font-semibold">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0f172a] text-[10px] font-bold text-white dark:bg-[#f8fafc] dark:text-[#0f172a]">1</span>
                Pilih jenis file yang ingin diunggah
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                {KIND_CHOICES.map((opt) => {
                  const Icon = opt.icon;
                  const active = kind === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        if (file) setPrevFileState({ kind, file });
                        setKind(opt.value);
                        setFile(null);
                        setStage('idle');
                      }}
                      className={`cursor-pointer rounded-xl border p-2.5 text-left transition-colors duration-150 ${
                        active
                          ? 'border-[#0f172a] bg-[#0f172a] text-white dark:border-white dark:bg-[#f8fafc] dark:text-[#0f172a]'
                          : 'border-black/[0.08] bg-[#f1f5f9] hover:border-black/25 dark:border-white/10 dark:bg-[#161c26] dark:hover:border-white/25'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-[#38bdf8] dark:text-[#2563eb]' : 'text-[#526072]'}`} />
                      <p className="mt-1.5 text-[11px] font-semibold leading-tight">{opt.title}</p>
                      <p className={`mt-0.5 text-[10px] ${active ? 'opacity-75' : 'text-[#526072]'}`}>{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3 lg:items-end">
              <div className="lg:col-span-2">
                <p className="mb-2 flex items-center gap-2 text-xs font-semibold">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0f172a] text-[10px] font-bold text-white dark:bg-[#f8fafc] dark:text-[#0f172a]">2</span>
                  Tarik &amp; lepas file {activeChoice.title} di sini
                </p>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-dashed px-5 py-4 transition-colors duration-150 ${
                    dragging
                      ? 'border-[#2563eb] bg-[#eff6ff] dark:bg-[#38bdf8]/10'
                      : 'border-black/20 bg-[#fafbfc] hover:border-black/40 dark:border-white/20 dark:bg-[#161c26] dark:hover:border-white/35'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[#0f172a] shadow-xs dark:bg-[#2a2e35] dark:text-white">
                      <UploadCloud className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">
                        {file ? file.name : 'Klik untuk memilih file atau tarik ke kotak ini'}
                      </p>
                      <p className="text-[11px] text-[#526072]">
                        {file ? `${formatBytes(file.size)} · Siap diunggah` : `Format: ${activeChoice.desc}`}
                      </p>
                    </div>
                  </div>
                  {file && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPrevFileState({ kind, file });
                        setFile(null);
                        setStage('idle');
                        showToast('Pilihan file dilepas. Klik Undo jika tidak sengaja.', 'info');
                      }}
                      className="shrink-0 cursor-pointer rounded-md bg-[#eff6ff] px-2.5 py-1 text-[10px] font-semibold text-[#1d4ed8] hover:bg-rose-50 hover:text-rose-600 dark:bg-[#38bdf8]/15 dark:text-[#38bdf8]"
                      title="Lepas file terpilih"
                    >
                      Dipilih · Lepas
                    </button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ASSET_FORMAT_META[kind].acceptAttr}
                    className="hidden"
                    onChange={(e) => {
                      const picked = e.target.files?.[0] ?? null;
                      e.target.value = '';
                      if (!picked) {
                        setFile(null);
                        return;
                      }
                      const validationErr = validateUploadFileClient(kind, picked, inferMime(picked));
                      if (validationErr) {
                        setFile(null);
                        setStage('idle');
                        showToast(validationErr, 'error');
                        return;
                      }
                      setFile(picked);
                      setStage('idle');
                    }}
                  />
                </div>
              </div>

              <div>
                <p className="mb-2 flex items-center gap-2 text-xs font-semibold">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0f172a] text-[10px] font-bold text-white dark:bg-[#f8fafc] dark:text-[#0f172a]">3</span>
                  Kirim &amp; validasi
                </p>
                <button
                  type="button"
                  disabled={uploading || !file}
                  onClick={() => void handleUpload()}
                  className="flex h-[74px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl bg-[#0f172a] px-5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#1e293b] disabled:opacity-45 dark:bg-[#f8fafc] dark:text-[#0f172a] dark:hover:bg-white"
                >
                  <span className="inline-flex items-center gap-2">
                    {uploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : stage === 'done' ? (
                      <Check className="h-4 w-4 text-[#38bdf8] dark:text-[#2563eb]" />
                    ) : (
                      <UploadCloud className="h-4 w-4 text-[#38bdf8] dark:text-[#2563eb]" />
                    )}
                    {uploadStepLabel[stage]}
                  </span>
                  {uploading && <span className="text-[10px] opacity-70">Mohon tunggu, jangan tutup halaman</span>}
                </button>
                {prevFileState && !uploading && (
                  <button
                    type="button"
                    onClick={() => {
                      setKind(prevFileState.kind);
                      setFile(prevFileState.file);
                      setPrevFileState(null);
                      setStage('idle');
                      showToast(`Pilihan file "${prevFileState.file.name}" dikembalikan.`, 'info');
                    }}
                    className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-black/10 bg-[#f1f5f9] px-3 py-1.5 text-[11px] font-semibold text-[#0f172a] hover:bg-[#e5e2d9] dark:border-white/12 dark:bg-white/[0.06] dark:text-zinc-200"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    Undo pilihan file ({prevFileState.file.name})
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      <SearchFilterBar
        activeTab={tab}
        onTabChange={setTab}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama file..."
        tabs={[
          { key: 'all', label: 'Semua' },
          { key: 'image', label: 'Foto' },
          { key: 'hero', label: 'Hero' },
          { key: 'floorplan', label: 'Denah' },
          { key: 'pdf', label: 'PDF' },
          { key: 'video', label: 'Video' },
          { key: 'model3d_mesh', label: 'Mesh 3D' },
          { key: 'model3d_packed', label: 'Mesh Ringan' },
          { key: 'model3d_texture', label: 'Tekstur 3D' },
        ]}
      />

      <div className={`overflow-x-auto rounded-2xl ${card}`}>
        {assets.length === 0 ? (
          <p className="p-10 text-center text-xs text-[#526072]">
            Belum ada file yang cocok di pustaka media.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-black/[0.06] bg-[#fafbfc] text-[11px] text-[#526072] dark:border-white/[0.06] dark:bg-white/[0.02]">
                <th className="px-4 py-3 font-medium">File</th>
                <th className="px-4 py-3 font-medium">Jenis</th>
                <th className="px-4 py-3 font-medium">Ukuran</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">ID Aset</th>
                <th className="px-4 py-3 font-medium">Waktu</th>
                <th className="px-4 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
              {assets.map((a) => {
                const isImg = a.status === 'active' && a.mime_type.startsWith('image/') && !a.object_key.startsWith('cctv/');
                return (
                  <tr key={a.id} className="transition-colors duration-100 hover:bg-[#f1f5f9]/60 dark:hover:bg-white/[0.03]">
                    <td className="px-4 py-3 font-semibold">
                      <span className="inline-flex items-center gap-2.5">
                        {isImg ? (
                          <img
                            src={assetPublicUrl(a.object_key)}
                            alt={a.original_filename}
                            loading="lazy"
                            className="h-9 w-9 rounded-lg object-cover"
                          />
                        ) : a.kind.startsWith('model3d') ? (
                          <FileBox className="h-5 w-5 text-[#2563eb] dark:text-[#38bdf8]" />
                        ) : (
                          <HardDrive className="h-5 w-5 text-[#526072]" />
                        )}
                        <span className="max-w-[200px] truncate">{a.original_filename}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#526072]">{KIND_LABEL[a.kind] ?? a.kind}</td>
                    <td className="px-4 py-3 tabular-nums">{formatBytes(a.actual_size_bytes ?? a.expected_size_bytes)}</td>
                    <td className="px-4 py-3">
                      <StatusPill
                        label={STATUS_LABEL[a.status] ?? a.status}
                        tone={a.status === 'active' ? 'green' : a.status === 'pending' ? 'amber' : 'neutral'}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void handleCopyId(a.id)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-black/[0.06] bg-[#f1f5f9] px-2 py-1 font-mono text-[10px] text-[#334155] hover:bg-[#e5e2d9] dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-300"
                        title="Salin kode file"
                      >
                        {a.id.slice(0, 8)}...
                        {copiedId === a.id ? <Check className="h-3 w-3 text-[#2563eb]" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[#526072]">{formatDateTime(a.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        {a.status === 'pending' && canWrite && (
                          <button
                            type="button"
                            onClick={() => void handleRetryVerify(a)}
                            className="cursor-pointer rounded-lg bg-[#e0f2fe] p-1.5 text-[#0369a1] hover:bg-[#f2dfd0] dark:bg-[#38bdf8]/15 dark:text-[#38bdf8]"
                            title="Verifikasi ulang"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {a.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleDownload(a)}
                            className="cursor-pointer rounded-lg border border-black/[0.08] bg-white p-1.5 text-[#0f172a] hover:bg-[#f5f6f7] dark:border-white/10 dark:bg-white/[0.06] dark:text-white"
                            title="Unduh"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(a)}
                            className="cursor-pointer rounded-lg bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300"
                            title="Hapus"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {hasMore && nextCursor && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void load(nextCursor)}
            className="cursor-pointer rounded-full bg-[#0f172a] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#1e293b] dark:bg-[#f8fafc] dark:text-[#0f172a]"
          >
            Muat lebih banyak
          </button>
        </div>
      )}

      {onNavigate && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onNavigate('guide')}
            className="cursor-pointer text-xs font-semibold text-[#2563eb] hover:underline dark:text-[#38bdf8]"
          >
            Lihat panduan lengkap format file &amp; solusi error di menu Panduan &amp; Bantuan →
          </button>
        </div>
      )}
    </div>
  );
}
