import { Check, Eye, FileText, Film, HardDrive, Image as ImageIcon, Loader2, Search, UploadCloud } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, assetPublicUrl, formatBytes } from '../lib/api';
import {
  ASSET_FORMAT_META,
  toFriendlyErrorMessage,
  validateUploadFileClient,
} from '../lib/error-messages';
import type { AssetKind, AssetRecord, CursorPage, PresignUploadResponse } from '../lib/types';
import { AdminModal } from './AdminModal';

function inferMime(file: File): string {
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

export function AssetPickerModal({
  open,
  title = 'Pilih Foto atau File',
  allowedKinds,
  selectedId,
  onSelect,
  onClose,
}: {
  open: boolean;
  title?: string;
  allowedKinds?: AssetKind[];
  selectedId?: string | null;
  onSelect: (asset: AssetRecord, publicUrl: string) => void;
  onClose: () => void;
}) {
  const { hasPermission, showToast, refreshStats } = useAdmin();
  const canUpload = hasPermission('media:write');
  const kindChoices: AssetKind[] = allowedKinds?.length
    ? allowedKinds
    : ['image', 'hero', 'floorplan', 'pdf', 'video'];

  const [mode, setMode] = useState<'browse' | 'upload'>('browse');
  const [items, setItems] = useState<AssetRecord[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  // Quick inline upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadKind, setUploadKind] = useState<AssetKind>(kindChoices[0]);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadStage, setUploadStage] = useState<'idle' | 'presign' | 'put' | 'verify'>('idle');

  useEffect(() => {
    if (!open) return;
    setMode('browse');
    setUploadKind(allowedKinds?.[0] ?? 'image');
    setFile(null);
    setUploadError(null);
    setUploadStage('idle');
  }, [open, allowedKinds]);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: 'active', limit: '80' });
      if (query.trim()) params.set('q', query.trim());
      if (allowedKinds && allowedKinds.length === 1) {
        params.set('kind', allowedKinds[0]);
      }
      const page = await apiFetch<CursorPage<AssetRecord>>(`/api/v1/admin/media?${params.toString()}`);
      const filtered = allowedKinds?.length
        ? page.items.filter((a) => allowedKinds.includes(a.kind))
        : page.items;
      setItems(filtered);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [allowedKinds, query]);

  useEffect(() => {
    if (!open || mode !== 'browse') return;
    const timer = window.setTimeout(() => void load(), 150);
    return () => window.clearTimeout(timer);
  }, [open, mode, load]);

  const isImageAsset = (a: AssetRecord) =>
    a.mime_type.startsWith('image/') && !a.object_key.startsWith('cctv/');

  const pickFile = (picked: File | null) => {
    setUploadError(null);
    if (!picked) {
      setFile(null);
      return;
    }
    const err = validateUploadFileClient(uploadKind, picked, inferMime(picked));
    if (err) {
      setFile(null);
      setUploadError(err);
      showToast(err, 'error');
      return;
    }
    setFile(picked);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    pickFile(e.dataTransfer.files?.[0] ?? null);
  };

  const handleQuickUpload = async () => {
    if (!file) {
      setUploadError('Pilih file terlebih dahulu.');
      return;
    }
    const mimeType = inferMime(file);
    const err = validateUploadFileClient(uploadKind, file, mimeType);
    if (err) {
      setUploadError(err);
      showToast(err, 'error');
      return;
    }
    setUploadError(null);
    try {
      setUploadStage('presign');
      const presign = await apiFetch<PresignUploadResponse>('/api/v1/admin/media/presign-upload', {
        method: 'POST',
        body: JSON.stringify({
          kind: uploadKind,
          filename: file.name,
          mime_type: mimeType,
          size_bytes: file.size,
        }),
      });
      if (!(presign.upload_url.startsWith('https://') || presign.upload_url.startsWith('http://') || presign.upload_url.startsWith('/'))) {
        throw new Error('Skema URL upload tidak diizinkan.');
      }

      setUploadStage('put');
      const putRes = await fetch(presign.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Upload ke storage gagal (HTTP ${putRes.status}).`);
      }

      setUploadStage('verify');
      const completed = await apiFetch<{ asset: AssetRecord }>(
        `/api/v1/admin/media/${presign.asset.id}/complete`,
        { method: 'POST', body: '{}' },
      );
      const finalAsset = completed?.asset ?? { ...presign.asset, status: 'active' as const };
      showToast(`"${file.name}" berhasil diunggah dan langsung dipilih.`);
      void refreshStats();
      onSelect(finalAsset, assetPublicUrl(finalAsset.object_key));
      onClose();
    } catch (e) {
      const friendly = e instanceof Error ? toFriendlyErrorMessage(e.message) : 'File belum berhasil diunggah.';
      setUploadError(friendly);
      showToast(friendly, 'error');
    } finally {
      setUploadStage('idle');
    }
  };

  const activeMeta = ASSET_FORMAT_META[uploadKind];
  const uploading = uploadStage !== 'idle';
  const stageText = {
    idle: 'Upload & Langsung Pilih',
    presign: 'Menyiapkan tautan upload...',
    put: 'Mengirim file...',
    verify: 'Memeriksa file...',
  }[uploadStage];

  return (
    <AdminModal
      open={open}
      title={title}
      subtitle="Pilih file yang sudah ada atau langsung unggah file baru tanpa meninggalkan formulir ini."
      onClose={onClose}
      maxWidth="max-w-4xl"
      busy={uploading}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-full bg-[#f1f5f9] p-1 dark:bg-white/[0.06]">
            <button
              type="button"
              onClick={() => setMode('browse')}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                mode === 'browse'
                  ? 'bg-tki-ink text-white dark:bg-white dark:text-tki-ink'
                  : 'text-tki-muted hover:text-tki-ink dark:text-zinc-300'
              }`}
            >
              Pustaka File
            </button>
            {canUpload && (
              <button
                type="button"
                onClick={() => setMode('upload')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  mode === 'upload'
                    ? 'bg-tki-accent text-white dark:bg-tki-bright dark:text-[#0b0f0d]'
                    : 'text-tki-accent hover:bg-tki-tint dark:text-tki-bright dark:hover:bg-white/10'
                }`}
              >
                <UploadCloud className="h-3.5 w-3.5" />
                Upload Baru
              </button>
            )}
          </div>

          {mode === 'browse' && (
            <div className="flex flex-1 items-center gap-2 rounded-full border border-black/10 bg-[#f1f5f9] px-3.5 py-2 sm:max-w-xs dark:border-white/12 dark:bg-tki-elev-2">
              <Search className="h-4 w-4 shrink-0 text-tki-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama file..."
                className="w-full bg-transparent text-xs outline-none"
              />
            </div>
          )}
        </div>

        {mode === 'upload' ? (
          <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-[#fafbfc] p-5 dark:border-white/10 dark:bg-white/[0.03]">
            {kindChoices.length > 1 && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold">Jenis file</label>
                <select
                  value={uploadKind}
                  onChange={(e) => {
                    setUploadKind(e.target.value as AssetKind);
                    setFile(null);
                    setUploadError(null);
                  }}
                  className="w-full max-w-xs rounded-lg border border-black/12 bg-white px-3 py-2 text-xs outline-none dark:border-white/15 dark:bg-tki-elev-2"
                >
                  {kindChoices.map((k) => (
                    <option key={k} value={k}>
                      {ASSET_FORMAT_META[k].label} ({ASSET_FORMAT_META[k].acceptedText})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
                dragging
                  ? 'border-tki-accent bg-tki-tint dark:bg-tki-bright/10'
                  : 'border-black/15 bg-white hover:border-tki-accent/60 dark:border-white/15 dark:bg-tki-elev-1'
              }`}
            >
              {previewUrl ? (
                <img src={previewUrl} alt="Pratinjau file" className="h-28 w-auto rounded-xl object-cover shadow-sm" />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-tki-tint text-tki-accent dark:bg-tki-bright/15 dark:text-tki-bright">
                  <UploadCloud className="h-6 w-6" />
                </div>
              )}
              <div>
                <p className="text-sm font-semibold">
                  {file ? file.name : `Tarik file ${activeMeta.label} ke sini atau klik untuk memilih`}
                </p>
                <p className="mt-1 text-xs text-tki-muted dark:text-zinc-400">
                  {file
                    ? `${formatBytes(file.size)} · Siap diunggah & langsung dipilih`
                    : `Format diterima: ${activeMeta.acceptedText} · Maks. 250 MB`}
                </p>
                {!file && <p className="mt-1 text-[11px] text-tki-muted dark:text-zinc-400">{activeMeta.exampleTip}</p>}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={activeMeta.acceptAttr}
                className="hidden"
                onChange={(e) => {
                  pickFile(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </div>

            {uploadError && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                {uploadError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setMode('browse')}
                className="cursor-pointer rounded-full px-4 py-2 text-xs font-semibold text-tki-muted hover:bg-black/5 dark:text-zinc-300 dark:hover:bg-white/10"
              >
                Kembali ke Pustaka
              </button>
              <button
                type="button"
                disabled={!file || uploading}
                onClick={() => void handleQuickUpload()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-tki-accent px-6 py-2.5 text-xs font-semibold text-white hover:bg-tki-accent-hover disabled:opacity-45 dark:bg-tki-bright dark:text-[#0b0f0d]"
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
                {stageText}
              </button>
            </div>
          </div>
        ) : loading ? (
          <p className="py-12 text-center text-xs text-tki-muted">Memuat pustaka file...</p>
        ) : items.length === 0 ? (
          <div className="rounded-2xl bg-[#f1f5f9] px-6 py-10 text-center dark:bg-white/[0.04]">
            <p className="text-xs text-tki-muted">Belum ada file aktif yang cocok.</p>
            {canUpload && (
              <button
                type="button"
                onClick={() => setMode('upload')}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-tki-accent px-4 py-2 text-xs font-semibold text-white hover:bg-tki-accent-hover dark:bg-tki-bright dark:text-[#0b0f0d]"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                Upload File Baru Sekarang
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {items.map((asset) => {
              const url = assetPublicUrl(asset.object_key);
              const selected = selectedId === asset.id;
              return (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    onSelect(asset, url);
                    onClose();
                  }}
                  className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition ${
                    selected
                      ? 'border-tki-accent ring-2 ring-tki-accent/30 dark:border-tki-bright'
                      : 'border-black/10 hover:border-tki-ink/40 dark:border-white/12 dark:hover:border-white/30'
                  }`}
                >
                  <div className="relative flex h-28 w-full items-center justify-center bg-[#e2e8f0] dark:bg-[#232730]">
                    {isImageAsset(asset) ? (
                      <img
                        src={url}
                        alt={asset.original_filename}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : asset.kind === 'pdf' ? (
                      <FileText className="h-8 w-8 text-[#3f6b4b]" />
                    ) : asset.kind === 'video' ? (
                      <Film className="h-8 w-8 text-tki-accent" />
                    ) : asset.kind.startsWith('image') ? (
                      <ImageIcon className="h-8 w-8 text-tki-muted" />
                    ) : (
                      <HardDrive className="h-8 w-8 text-tki-muted" />
                    )}
                    {selected && (
                      <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-tki-accent text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                    <span className="pointer-events-none absolute inset-x-1.5 bottom-1.5 hidden items-center justify-center gap-1 rounded-md bg-black/65 py-0.5 text-[10px] font-medium text-white group-hover:flex">
                      <Eye className="h-3 w-3" /> Pilih
                    </span>
                  </div>
                  <div className="p-2">
                    <p className="truncate text-[11px] font-semibold">{asset.original_filename}</p>
                    <p className="text-[10px] text-tki-muted">
                      {formatBytes(asset.actual_size_bytes ?? asset.expected_size_bytes)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </AdminModal>
  );
}
