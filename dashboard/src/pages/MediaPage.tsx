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
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { PageHeader, SearchFilterBar, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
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

export function MediaPage() {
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
        setFile(null);
        setStage('idle');
        showToast(validationErr, 'error');
        return;
      }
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
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1d242c] text-[10px] font-bold text-white dark:bg-[#eceae4] dark:text-[#1d242c]">1</span>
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
                        setKind(opt.value);
                        setFile(null);
                        setStage('idle');
                      }}
                      className={`cursor-pointer rounded-xl border p-2.5 text-left transition-colors duration-150 ${
                        active
                          ? 'border-[#1d242c] bg-[#1d242c] text-white dark:border-white dark:bg-[#eceae4] dark:text-[#1d242c]'
                          : 'border-black/[0.08] bg-[#f1efe9] hover:border-black/25 dark:border-white/10 dark:bg-[#1c1f24] dark:hover:border-white/25'
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-[#34d399] dark:text-[#1b7f52]' : 'text-[#5b646f]'}`} />
                      <p className="mt-1.5 text-[11px] font-semibold leading-tight">{opt.title}</p>
                      <p className={`mt-0.5 text-[10px] ${active ? 'opacity-75' : 'text-[#5b646f]'}`}>{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-3 lg:items-end">
              <div className="lg:col-span-2">
                <p className="mb-2 flex items-center gap-2 text-xs font-semibold">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1d242c] text-[10px] font-bold text-white dark:bg-[#eceae4] dark:text-[#1d242c]">2</span>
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
                      ? 'border-[#1b7f52] bg-[#e6f4ed] dark:bg-[#34d399]/10'
                      : 'border-black/20 bg-[#fafbfc] hover:border-black/40 dark:border-white/20 dark:bg-[#1c1f24] dark:hover:border-white/35'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[#1d242c] shadow-xs dark:bg-[#2a2e35] dark:text-white">
                      <UploadCloud className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">
                        {file ? file.name : 'Klik untuk memilih file atau tarik ke kotak ini'}
                      </p>
                      <p className="text-[11px] text-[#5b646f]">
                        {file ? `${formatBytes(file.size)} · Siap diunggah` : `Format: ${activeChoice.desc}`}
                      </p>
                    </div>
                  </div>
                  {file && (
                    <span className="shrink-0 rounded-md bg-[#e6f4ed] px-2.5 py-1 text-[10px] font-semibold text-[#16603f] dark:bg-[#34d399]/15 dark:text-[#34d399]">
                      Dipilih
                    </span>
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
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#1d242c] text-[10px] font-bold text-white dark:bg-[#eceae4] dark:text-[#1d242c]">3</span>
                  Kirim &amp; validasi
                </p>
                <button
                  type="button"
                  disabled={uploading || !file}
                  onClick={() => void handleUpload()}
                  className="flex h-[74px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-xl bg-[#1d242c] px-5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#27303a] disabled:opacity-45 dark:bg-[#eceae4] dark:text-[#1d242c] dark:hover:bg-white"
                >
                  <span className="inline-flex items-center gap-2">
                    {uploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : stage === 'done' ? (
                      <Check className="h-4 w-4 text-[#34d399] dark:text-[#1b7f52]" />
                    ) : (
                      <UploadCloud className="h-4 w-4 text-[#34d399] dark:text-[#1b7f52]" />
                    )}
                    {uploadStepLabel[stage]}
                  </span>
                  {uploading && <span className="text-[10px] opacity-70">Mohon tunggu, jangan tutup halaman</span>}
                </button>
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
          <p className="p-10 text-center text-xs text-[#5b646f]">
            Belum ada file yang cocok di pustaka media.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-black/[0.06] bg-[#fafbfc] text-[11px] text-[#5b646f] dark:border-white/[0.06] dark:bg-white/[0.02]">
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
                  <tr key={a.id} className="transition-colors duration-100 hover:bg-[#f1efe9]/60 dark:hover:bg-white/[0.03]">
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
                          <FileBox className="h-5 w-5 text-[#1b7f52] dark:text-[#34d399]" />
                        ) : (
                          <HardDrive className="h-5 w-5 text-[#5b646f]" />
                        )}
                        <span className="max-w-[200px] truncate">{a.original_filename}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#5b646f]">{KIND_LABEL[a.kind] ?? a.kind}</td>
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
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-black/[0.06] bg-[#f1efe9] px-2 py-1 font-mono text-[10px] text-[#334155] hover:bg-[#e5e2d9] dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-300"
                        title="Salin kode file"
                      >
                        {a.id.slice(0, 8)}...
                        {copiedId === a.id ? <Check className="h-3 w-3 text-[#1b7f52]" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[#5b646f]">{formatDateTime(a.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        {a.status === 'pending' && canWrite && (
                          <button
                            type="button"
                            onClick={() => void handleRetryVerify(a)}
                            className="cursor-pointer rounded-lg bg-[#faefe6] p-1.5 text-[#9a5226] hover:bg-[#f2dfd0] dark:bg-[#e39a62]/15 dark:text-[#e39a62]"
                            title="Verifikasi ulang"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {a.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleDownload(a)}
                            className="cursor-pointer rounded-lg border border-black/[0.08] bg-white p-1.5 text-[#1d242c] hover:bg-[#f5f6f7] dark:border-white/10 dark:bg-white/[0.06] dark:text-white"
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
            className="cursor-pointer rounded-full bg-[#1d242c] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#27303a] dark:bg-[#eceae4] dark:text-[#1d242c]"
          >
            Muat lebih banyak
          </button>
        </div>
      )}

      <section className={`rounded-2xl p-5 sm:p-6 ${card}`} aria-labelledby="media-docs-heading">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.06] pb-4 dark:border-white/[0.08]">
          <div>
            <h2 id="media-docs-heading" className="text-sm font-bold">
              Dokumentasi &amp; Panduan Unggah File
            </h2>
            <p className="mt-1 text-xs text-[#5b646f] dark:text-zinc-400">
              Panduan format file, batas ukuran, dan solusi cepat jika unggahan ditolak.
            </p>
          </div>
          <span className="rounded-full bg-[#e6f4ed] px-3 py-1 text-[11px] font-semibold text-[#16603f] dark:bg-[#34d399]/15 dark:text-[#34d399]">
            Batas maks. 250 MB / file
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {KIND_CHOICES.map((opt) => {
            const meta = ASSET_FORMAT_META[opt.value];
            return (
              <div
                key={opt.value}
                className="rounded-xl border border-black/[0.06] bg-[#fafbfc] p-3.5 dark:border-white/[0.08] dark:bg-white/[0.03]"
              >
                <p className="text-xs font-semibold">{opt.title}</p>
                <p className="mt-1 text-[11px] font-medium text-[#16603f] dark:text-[#34d399]">{meta.acceptedText}</p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#5b646f] dark:text-zinc-400">{meta.exampleTip}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-4 rounded-xl border border-[#c4713b]/20 bg-[#faefe6]/70 p-4 dark:border-[#e39a62]/25 dark:bg-[#e39a62]/10">
          <p className="text-xs font-semibold text-[#9a5226] dark:text-[#e39a62]">
            Masalah yang sering terjadi &amp; cara mengatasinya
          </p>
          <ul className="mt-2 grid gap-1.5 text-[11.5px] leading-relaxed text-[#4f3a29] dark:text-zinc-200 sm:grid-cols-2">
            <li>
              <strong>Mengunggah Word (.docx) ke Brosur PDF:</strong> buka file di Microsoft Word atau Google Docs, pilih{' '}
              <em>Simpan sebagai / Ekspor ke PDF</em>, lalu unggah hasil <code>.pdf</code>.
            </li>
            <li>
              <strong>File ditolak karena isi tidak cocok:</strong> jangan hanya mengganti nama ekstensi file (misalnya{' '}
              <code>.jpg</code> diubah ke <code>.pdf</code>). Gunakan ekspor asli dari aplikasi pembuatnya.
            </li>
            <li>
              <strong>Gambar terlalu besar atau lambat dimuat:</strong> kompres terlebih dahulu ke WebP/JPG (umumnya di bawah 2 MB
              untuk foto galeri agar website cepat).
            </li>
            <li>
              <strong>Status &quot;Menunggu verifikasi&quot;:</strong> jika koneksi sempat terputus saat unggah, klik tombol{' '}
              <em>Verifikasi ulang</em> pada baris file tersebut.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
