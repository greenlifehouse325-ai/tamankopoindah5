import { ArrowLeft, ArrowRight, Check, Eye, Loader2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useAdmin } from '../lib/admin-context';

export interface FlowStep {
  title: string;
  subtitle?: string;
}

export function GuidedFlowModal({
  open,
  title,
  steps,
  activeStep,
  onStepChange,
  onClose,
  onSubmit,
  submitting = false,
  submitLabel = 'Simpan',
  stepError,
  canProceed = true,
  maxWidth,
  preview,
  previewTitle = 'Pratinjau Tampilan Website',
  children,
}: {
  open: boolean;
  title: string;
  steps: FlowStep[];
  activeStep: number;
  onStepChange: (index: number) => void;
  onClose: () => void;
  onSubmit: () => void;
  submitting?: boolean;
  submitLabel?: string;
  stepError?: string | null;
  canProceed?: boolean;
  maxWidth?: string;
  preview?: ReactNode;
  previewTitle?: string;
  children: ReactNode;
}) {
  const { isDark, confirmDialog } = useAdmin();
  const [mobilePane, setMobilePane] = useState<'form' | 'preview'>('form');
  const isFirst = activeStep === 0;
  const isLast = activeStep === steps.length - 1;
  const resolvedWidth = maxWidth ?? (preview ? 'max-w-6xl' : 'max-w-4xl');

  useEffect(() => {
    if (open) setMobilePane('form');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDialog && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, confirmDialog, submitting, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090a0c]/50 p-4 backdrop-blur-xs"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`animate-modal-in flex max-h-[92vh] w-full ${resolvedWidth} flex-col overflow-hidden rounded-[26px] border ${
          isDark
            ? 'border-white/10 bg-[#141619] text-white'
            : 'border-black/10 bg-white text-[#111315] shadow-[0_24px_60px_rgba(18,20,23,0.16)]'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-start justify-between gap-4 border-b px-6 pt-5 pb-4 ${
            isDark ? 'border-white/[0.08]' : 'border-black/[0.06]'
          }`}
        >
          <div>
            <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight">
              {title}
            </h3>
            {steps[activeStep]?.subtitle && (
              <p className="mt-0.5 text-xs text-[#6b7280] dark:text-zinc-400">
                {steps[activeStep].subtitle}
              </p>
            )}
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
              disabled={submitting}
              onClick={() => {
                if (!submitting) onClose();
              }}
              aria-label="Tutup"
              className="cursor-pointer rounded-lg p-1.5 text-[#6b7280] transition-colors duration-150 hover:bg-[#f5f6f7] hover:text-[#111315] disabled:opacity-40 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clean Step Indicator Strip */}
        <div
          className={`flex items-center gap-2 overflow-x-auto border-b px-6 py-3 ${
            isDark ? 'border-white/[0.06] bg-white/[0.02]' : 'border-black/[0.05] bg-[#fafbfc]'
          }`}
        >
          {steps.map((step, idx) => {
            const done = idx < activeStep;
            const current = idx === activeStep;
            return (
              <div key={step.title} className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={idx > activeStep && !canProceed}
                  onClick={() => {
                    if (idx <= activeStep) onStepChange(idx);
                  }}
                  className={`flex items-center gap-2 text-xs transition-colors duration-150 ${
                    idx <= activeStep ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                      done
                        ? 'bg-[#22c55e] text-[#0b0c0e]'
                        : current
                          ? 'bg-[#121417] text-white dark:bg-white dark:text-[#121417]'
                          : 'border border-black/15 text-[#6b7280] dark:border-white/20 dark:text-zinc-400'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                  </span>
                  <span
                    className={`whitespace-nowrap ${
                      current
                        ? 'font-semibold text-[#111315] dark:text-white'
                        : done
                          ? 'font-medium text-[#16a34a] dark:text-[#4ade80]'
                          : 'text-[#6b7280] dark:text-zinc-400'
                    }`}
                  >
                    {step.title}
                  </span>
                </button>
                {idx < steps.length - 1 && (
                  <span
                    className={`h-px w-6 ${
                      done ? 'bg-[#22c55e]' : isDark ? 'bg-white/12' : 'bg-black/10'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Body */}
        {preview ? (
          <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.85fr)]">
            <div
              className={`min-h-0 overflow-y-auto px-6 py-5 ${mobilePane === 'preview' ? 'hidden lg:block' : 'block'}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && !isLast) {
                  e.preventDefault();
                  if (canProceed) onStepChange(activeStep + 1);
                }
              }}
            >
              {children}
              {stepError && (
                <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                  {stepError}
                </p>
              )}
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
          <div
            className="flex-1 overflow-y-auto px-6 py-5"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && !isLast) {
                e.preventDefault();
                if (canProceed) onStepChange(activeStep + 1);
              }
            }}
          >
            {children}
            {stepError && (
              <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                {stepError}
              </p>
            )}
          </div>
        )}

        {/* Footer Controls */}
        <div
          className={`flex items-center justify-between gap-3 border-t px-6 py-3.5 ${
            isDark ? 'border-white/[0.08] bg-white/[0.02]' : 'border-black/[0.06] bg-[#fafbfc]'
          }`}
        >
          <span className="text-[11px] tabular-nums text-[#6b7280]">
            Langkah {activeStep + 1} dari {steps.length}
          </span>

          <div className="flex items-center gap-2">
            {isFirst ? (
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-lg border border-black/10 bg-white px-4 py-2 text-xs font-medium text-[#111315] transition-colors duration-150 hover:bg-[#f5f6f7] dark:border-white/12 dark:bg-transparent dark:text-zinc-200 dark:hover:bg-white/[0.06]"
              >
                Batal
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onStepChange(activeStep - 1)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-black/10 bg-white px-3.5 py-2 text-xs font-medium text-[#111315] transition-colors duration-150 hover:bg-[#f5f6f7] dark:border-white/12 dark:bg-transparent dark:text-zinc-200 dark:hover:bg-white/[0.06]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                disabled={submitting || !canProceed}
                onClick={onSubmit}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#121417] px-5 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#23272e] disabled:opacity-50 dark:bg-white dark:text-[#121417] dark:hover:bg-zinc-200"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submitting ? 'Menyimpan...' : submitLabel}
              </button>
            ) : (
              <button
                type="button"
                disabled={!canProceed}
                onClick={() => onStepChange(activeStep + 1)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#121417] px-4 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#23272e] disabled:opacity-40 dark:bg-white dark:text-[#121417] dark:hover:bg-zinc-200"
              >
                Lanjut
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Simple numeric stepper (- / +) for room/floor counts so admins don't type raw digits. */
export function NumberStepper({
  label,
  value,
  min = 0,
  max = 20,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="rounded-xl border border-black/[0.08] bg-[#f6f7f9] p-3 dark:border-white/10 dark:bg-[#1c1f24]">
      <span className="block text-[11px] font-medium text-[#6b7280] dark:text-zinc-400">
        {label}
      </span>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-black/10 bg-white text-sm font-bold text-[#111315] hover:bg-[#f0f2f4] dark:border-white/12 dark:bg-[#262a31] dark:text-white"
        >
          −
        </button>
        <span className="text-base font-bold tabular-nums">{value}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-black/10 bg-white text-sm font-bold text-[#111315] hover:bg-[#f0f2f4] dark:border-white/12 dark:bg-[#262a31] dark:text-white"
        >
          +
        </button>
      </div>
    </div>
  );
}
