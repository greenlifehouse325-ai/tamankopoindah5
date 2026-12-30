import { CheckCircle2, History, RotateCcw, Trash2 } from 'lucide-react';
import { formatDraftTime } from '../lib/use-draft';

/**
 * Bar status draf di dalam modal formulir: menawarkan pemulihan draf lama atau
 * menampilkan indikator penyimpanan otomatis secara halus.
 */
export function DraftStatusBar({
  savedAt,
  pendingRestoreAt,
  onRestore,
  onDiscard,
}: {
  savedAt: string | null;
  pendingRestoreAt: string | null;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  if (pendingRestoreAt) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#0284c7]/25 bg-[#e0f2fe] px-3.5 py-2.5 text-xs dark:border-[#38bdf8]/30 dark:bg-[#38bdf8]/12">
        <span className="inline-flex items-center gap-2 font-medium text-[#0c4a6e] dark:text-[#7dd3fc]">
          <History className="h-4 w-4 shrink-0" />
          Ditemukan draf yang belum selesai ({formatDraftTime(pendingRestoreAt)}).
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRestore}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#0f172a] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#1e293b] dark:bg-[#f8fafc] dark:text-[#0f172a]"
          >
            <RotateCcw className="h-3 w-3" />
            Lanjutkan Draf
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#0c4a6e] hover:bg-black/5 dark:text-[#7dd3fc] dark:hover:bg-white/10"
          >
            Buang
          </button>
        </div>
      </div>
    );
  }

  if (!savedAt) return null;

  return (
    <div className="mb-3 flex items-center justify-between gap-2 text-[11px] text-[#1d4ed8] dark:text-[#38bdf8]">
      <span className="inline-flex items-center gap-1.5 font-medium">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Draf tersimpan otomatis ({formatDraftTime(savedAt)})
      </span>
      <button
        type="button"
        onClick={onDiscard}
        className="inline-flex cursor-pointer items-center gap-1 text-[#526072] hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-300"
      >
        <Trash2 className="h-3 w-3" />
        Reset draf
      </button>
    </div>
  );
}

/**
 * Kartu pemberitahuan di halaman daftar ketika ada draf pembuatan baru yang tersimpan.
 */
export function SavedDraftCard({
  label,
  savedAt,
  onResume,
  onDiscard,
}: {
  label: string;
  savedAt: string;
  onResume: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2563eb]/20 bg-[#eff6ff]/75 px-4 py-3 text-xs dark:border-[#38bdf8]/25 dark:bg-[#38bdf8]/10">
      <div className="flex items-center gap-2.5 text-[#1e40af] dark:text-[#bae6fd]">
        <History className="h-4 w-4 shrink-0" />
        <span>
          Anda punya draf <strong>{label}</strong> yang belum selesai (tersimpan {formatDraftTime(savedAt)}).
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onResume}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#0f172a] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1e293b] dark:bg-[#f8fafc] dark:text-[#0f172a]"
        >
          <RotateCcw className="h-3 w-3" />
          Lanjutkan
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#526072] hover:bg-black/5 hover:text-rose-600 dark:text-zinc-300 dark:hover:bg-white/10"
        >
          Hapus draf
        </button>
      </div>
    </div>
  );
}
