import { Check, FileText, Film, HardDrive, Image as ImageIcon, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch, assetPublicUrl, formatBytes } from '../lib/api';
import type { AssetKind, AssetRecord, CursorPage } from '../lib/types';
import { AdminModal } from './AdminModal';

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
  const [items, setItems] = useState<AssetRecord[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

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
    if (!open) return;
    const timer = window.setTimeout(() => void load(), 150);
    return () => window.clearTimeout(timer);
  }, [open, load]);

  const isImageAsset = (a: AssetRecord) =>
    a.mime_type.startsWith('image/') && !a.object_key.startsWith('cctv/');

  return (
    <AdminModal
      open={open}
      title={title}
      subtitle="Pilih file aktif dari pustaka media agar langsung terhubung tanpa mengetik kode."
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 rounded-xl border border-black/10 bg-[#f1efe9] px-3.5 py-2 dark:border-white/12 dark:bg-[#1c1f24]">
          <Search className="h-4 w-4 text-[#5b646f]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama file..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>

        {loading ? (
          <p className="py-10 text-center text-xs text-[#5b646f]">Memuat pustaka file...</p>
        ) : items.length === 0 ? (
          <p className="rounded-xl bg-[#f1efe9] py-10 text-center text-xs text-[#5b646f] dark:bg-white/[0.04]">
            Belum ada file aktif yang cocok. Unggah terlebih dahulu di menu Foto &amp; File.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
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
                      ? 'border-[#1b7f52] ring-2 ring-[#1b7f52]/30 dark:border-[#34d399]'
                      : 'border-black/10 hover:border-[#1d242c]/40 dark:border-white/12 dark:hover:border-white/30'
                  }`}
                >
                  <div className="relative flex h-24 w-full items-center justify-center bg-[#eae7df] dark:bg-[#232730]">
                    {isImageAsset(asset) ? (
                      <img
                        src={url}
                        alt={asset.original_filename}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : asset.kind === 'pdf' ? (
                      <FileText className="h-7 w-7 text-[#c4713b]" />
                    ) : asset.kind === 'video' ? (
                      <Film className="h-7 w-7 text-[#1b7f52]" />
                    ) : asset.kind.startsWith('image') ? (
                      <ImageIcon className="h-7 w-7 text-[#5b646f]" />
                    ) : (
                      <HardDrive className="h-7 w-7 text-[#5b646f]" />
                    )}
                    {selected && (
                      <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#1b7f52] text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="truncate text-[11px] font-semibold">{asset.original_filename}</p>
                    <p className="text-[10px] text-[#5b646f]">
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
