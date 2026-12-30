import { Eye, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useAdmin } from '../lib/admin-context';

export function AdminModal({
  open,
  title,
  subtitle,
  onClose,
  children,
  preview,
  previewTitle = 'Pratinjau Tampilan Website',
  maxWidth,
  busy = false,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  preview?: ReactNode;
  previewTitle?: string;
  maxWidth?: string;
  busy?: boolean;
}) {
  const { isDark, confirmDialog } = useAdmin();
  const [mobilePane, setMobilePane] = useState<'form' | 'preview'>('form');
  const resolvedWidth = maxWidth ?? (preview ? 'max-w-5xl' : 'max-w-3xl');

  useEffect(() => {
    if (open) setMobilePane('form');
  }, [open]);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090a0c]/50 p-3 backdrop-blur-xs sm:p-5"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`animate-modal-in relative flex max-h-[92vh] w-full ${resolvedWidth} flex-col overflow-hidden rounded-[26px] border ${
          isDark
            ? 'border-white/10 bg-[#141619] text-white shadow-2xl'
            : 'border-[#121417]/10 bg-white text-[#111315] shadow-[0_24px_60px_rgba(18,20,23,0.18)]'
        }`}
      >
        <div
          className={`flex items-start justify-between gap-4 border-b px-6 py-4 ${
            isDark ? 'border-white/[0.08]' : 'border-[#121417]/[0.06]'
          }`}
        >
          <div className="min-w-0">
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight sm:text-xl">
              {title}
            </h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#6b7280]">{subtitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {preview && (
              <div className="inline-flex rounded-full bg-[#f1efe9] p-0.5 lg:hidden dark:bg-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setMobilePane('form')}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold ${
                    mobilePane === 'form' ? 'bg-[#1d242c] text-white dark:bg-[#eceae4] dark:text-[#1d242c]' : 'text-[#5b646f]'
                  }`}
                >
                  Form
                </button>
                <button
                  type="button"
                  onClick={() => setMobilePane('preview')}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold ${
                    mobilePane === 'preview' ? 'bg-[#1b7f52] text-white dark:bg-[#34d399] dark:text-[#111316]' : 'text-[#5b646f]'
                  }`}
                >
                  Pratinjau
                </button>
              </div>
            )}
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
        </div>

        {preview ? (
          <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[minmax(0,1.22fr)_minmax(300px,0.78fr)]">
            <div className={`min-h-0 overflow-y-auto px-6 py-5 ${mobilePane === 'preview' ? 'hidden lg:block' : 'block'}`}>
              {children}
            </div>
            <aside
              className={`min-h-0 overflow-y-auto border-l px-5 py-5 ${
                isDark ? 'border-white/[0.08] bg-[#101216]' : 'border-black/[0.06] bg-[#f7f6f2]'
              } ${mobilePane === 'form' ? 'hidden lg:block' : 'block'}`}
            >
              <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-[#1b7f52] uppercase dark:text-[#34d399]">
                <Eye className="h-3.5 w-3.5" />
                {previewTitle}
              </p>
              {preview}
            </aside>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        )}
      </div>
    </div>
  );
}
