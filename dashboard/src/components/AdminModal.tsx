import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useAdmin } from '../lib/admin-context';

export function AdminModal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-xl',
  busy = false,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
  busy?: boolean;
}) {
  const { isDark, confirmDialog } = useAdmin();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDialog && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, confirmDialog, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090a0c]/45 p-4 backdrop-blur-xs"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`animate-modal-in relative flex max-h-[88vh] w-full ${maxWidth} flex-col overflow-hidden rounded-[28px] border ${
          isDark
            ? 'border-white/10 bg-[#141619] text-white shadow-2xl'
            : 'border-[#121417]/10 bg-white text-[#111315] shadow-[0_24px_60px_rgba(18,20,23,0.16)]'
        }`}
      >
        <div
          className={`flex items-start justify-between gap-4 border-b px-6 py-4 ${
            isDark ? 'border-white/[0.08]' : 'border-[#121417]/[0.06]'
          }`}
        >
          <div>
            <h3 className="font-[family-name:var(--font-display)] text-base font-bold tracking-tight sm:text-lg">
              {title}
            </h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#6b7280]">{subtitle}</p>}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!busy) onClose();
            }}
            aria-label="Tutup modal"
            className={`cursor-pointer rounded-full p-2 transition disabled:opacity-40 ${
              isDark
                ? 'bg-white/[0.06] text-zinc-300/70 hover:bg-white/12 hover:text-white'
                : 'bg-[#f5f6f7] text-[#6b7280] hover:bg-[#e8eaee] hover:text-[#121417]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
