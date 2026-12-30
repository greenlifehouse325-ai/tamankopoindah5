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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#c4713b]/25 bg-[#faefe6] px-3.5 py-2.5 text-xs dark:border-[#e39a62]/30 dark:bg-[#e39a62]/12">
        <span className="inline-flex items-center gap-2 font-medium text-[#7c3f18] dark:text-[#f1b687]">
          <History className="h-4 w-4 shrink-0" />
          Ditemukan draf yang belum selesai ({formatDraftTime(pendingRestoreAt)}).
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRestore}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#1d242c] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#27303a] dark:bg-[#eceae4] dark:text-[#1d242c]"
          >
            <RotateCcw className="h-3 w-3" />
            Lanjutkan Draf
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#7c3f18] hover:bg-black/5 dark:text-[#f1b687] dark:hover:bg-white/10"
          >
            Buang
          </button>
        </div>
      </div>
    );
  }

  if (!savedAt) return null;

  return (
    <div className="mb-3 flex items-center justify-between gap-2 text-[11px] text-[#16603f] dark:text-[#34d399]">
      <span className="inline-flex items-center gap-1.5 font-medium">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        Draf tersimpan otomatis ({formatDraftTime(savedAt)})
      </span>
      <button
        type="button"
        onClick={onDiscard}
        className="inline-flex cursor-pointer items-center gap-1 text-[#5b646f] hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-300"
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
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1b7f52]/20 bg-[#e6f4ed]/75 px-4 py-3 text-xs dark:border-[#34d399]/25 dark:bg-[#34d399]/10">
      <div className="flex items-center gap-2.5 text-[#144c33] dark:text-[#9eeac5]">
        <History className="h-4 w-4 shrink-0" />
        <span>
          Anda punya draf <strong>{label}</strong> yang belum selesai (tersimpan {formatDraftTime(savedAt)}).
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onResume}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1d242c] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#27303a] dark:bg-[#eceae4] dark:text-[#1d242c]"
        >
          <RotateCcw className="h-3 w-3" />
          Lanjutkan
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#5b646f] hover:bg-black/5 hover:text-rose-600 dark:text-zinc-300 dark:hover:bg-white/10"
        >
          Hapus draf
        </button>
      </div>
    </div>
  );
}
