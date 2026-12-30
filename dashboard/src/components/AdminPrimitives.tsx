import { ArrowUpRight, Plus, Search } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAdmin } from '../lib/admin-context';
import { resolveMediaThumb } from '../lib/media-ref';

export function useAdminTheme() {
  const { isDark } = useAdmin();

  const card = isDark
    ? 'border border-white/[0.08] bg-tki-surface text-white'
    : 'border border-slate-900/[0.08] bg-white text-tki-ink shadow-[0_2px_14px_rgba(var(--tki-shadow-rgb),0.03)]';

  const subtleCard = isDark
    ? 'border border-white/[0.07] bg-tki-elev-2'
    : 'border border-slate-200/80 bg-tki-canvas';

  const input = `mt-1.5 w-full rounded-lg border px-3.5 py-2 text-xs sm:text-sm outline-none transition-colors duration-150 ${
    isDark
      ? 'border-white/12 bg-tki-elev-2 text-white placeholder:text-slate-400/70 focus:border-tki-bright/70'
      : 'border-slate-300/80 bg-tki-canvas text-tki-ink placeholder:text-slate-400 focus:border-tki-accent/60 focus:bg-white'
  }`;

  const label = `block text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-tki-ink'}`;

  const pillBtn = (active: boolean) =>
    `cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
      active
        ? isDark
          ? 'bg-white text-tki-ink font-semibold'
          : 'bg-tki-ink text-white font-semibold'
        : isDark
          ? 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
          : 'text-slate-500 hover:text-tki-ink hover:bg-tki-tint'
    }`;

  return { isDark, card, subtleCard, input, label, pillBtn };
}

export function PageHeader({
  title,
  description,
  countLabel,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  countLabel?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { isDark } = useAdmin();

  return (
    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-[family-name:var(--font-display)] text-[26px] leading-none font-bold tracking-tight sm:text-[30px]">
            {title}
          </h1>
          {countLabel && (
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-semibold tabular-nums ${
                isDark ? 'bg-tki-bright/15 text-tki-bright' : 'bg-tki-soft text-tki-accent-3'
              }`}
            >
              {countLabel}
            </span>
          )}
        </div>
        <p className={`mt-2 text-sm ${isDark ? 'text-zinc-300/60' : 'text-[#6b7280]'}`}>
          {description}
        </p>
      </div>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="group inline-flex h-10 cursor-pointer items-center gap-3 self-start rounded-full bg-tki-ink pr-1.5 pl-4 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(var(--tki-shadow-rgb),0.18)] transition hover:bg-tki-ink-hover dark:bg-white dark:text-tki-ink dark:hover:bg-tki-soft lg:self-auto"
        >
          <span className="inline-flex items-center gap-1.5">
            <Plus className="h-3.5 w-3.5 text-tki-bright dark:text-tki-accent" />
            {actionLabel}
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-tki-accent text-white transition-transform group-hover:rotate-45 dark:bg-tki-accent dark:text-white">
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </button>
      )}
    </div>
  );
}

export function SearchFilterBar({
  search,
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  tabs,
  activeTab,
  onTabChange,
  rightExtra,
}: {
  search?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  tabs?: Array<{ key: string; label: string }>;
  activeTab?: string;
  onTabChange?: (key: string) => void;
  rightExtra?: ReactNode;
}) {
  const { isDark, pillBtn } = useAdminTheme();

  return (
    <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
      {tabs && onTabChange && (
        <div
          className={`inline-flex max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-2xl p-1.5 shadow-[0_4px_18px_rgba(18,20,23,0.03)] ${
            isDark ? 'bg-tki-elev-1' : 'bg-white'
          }`}
        >
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => onTabChange(t.key)}
              className={pillBtn(activeTab === t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-2.5">
        {rightExtra}
        {onSearchChange !== undefined && (
          <div
            className={`flex h-10 w-full items-center gap-2 rounded-full px-4 shadow-[0_4px_18px_rgba(18,20,23,0.03)] md:w-60 ${
              isDark ? 'bg-tki-elev-1' : 'bg-white'
            }`}
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-[#6b7280]" />
            <input
              type="text"
              value={search ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs outline-none placeholder:text-[#6b7280]/65"
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function StatusPill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'green' | 'amber' | 'rose' | 'neutral';
}) {
  const styles = {
    green: 'bg-tki-soft text-tki-accent-3 dark:bg-tki-bright/15 dark:text-tki-bright',
    amber: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    rose: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
    neutral: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300',
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles[tone]}`}>
      {label}
    </span>
  );
}

export function MediaThumb({
  src,
  alt,
  className = 'h-32 w-full',
  fallbackIcon,
  fallbackText,
  width = 480,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackIcon?: ReactNode;
  fallbackText?: string;
  width?: 480 | 960;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const url = resolveMediaThumb(src, width);
  const showFallback = !url || failedSrc === url;

  if (showFallback) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400 dark:bg-white/[0.06] dark:text-slate-500 ${className}`}
      >
        {fallbackIcon}
        {fallbackText && <span className="px-2 text-center text-[10.5px] font-medium">{fallbackText}</span>}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(url)}
      className={`object-cover ${className}`}
    />
  );
}
