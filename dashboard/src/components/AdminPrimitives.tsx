import { ArrowUpRight, Plus, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAdmin } from '../lib/admin-context';

export function useAdminTheme() {
  const { isDark } = useAdmin();

  const card = isDark
    ? 'border border-white/[0.08] bg-[#181b20] text-[#eceae4]'
    : 'border border-[#1d242c]/[0.1] bg-[#f9f8f4] text-[#1d242c]';

  const subtleCard = isDark
    ? 'border border-white/[0.07] bg-[#1c1f24]'
    : 'border border-black/[0.06] bg-[#f6f7f9]';

  const input = `mt-1.5 w-full rounded-lg border px-3.5 py-2 text-xs sm:text-sm outline-none transition-colors duration-150 ${
    isDark
      ? 'border-white/12 bg-[#1c1f24] text-white placeholder:text-zinc-400/60 focus:border-[#22c55e]/70'
      : 'border-black/[0.12] bg-[#f6f7f9] text-[#111315] placeholder:text-[#6b7280]/70 focus:border-[#121417]/50 focus:bg-white'
  }`;

  const label = `block text-xs font-semibold ${isDark ? 'text-zinc-200/85' : 'text-[#1f2328]'}`;

  const pillBtn = (active: boolean) =>
    `cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
      active
        ? isDark
          ? 'bg-white text-[#121417] font-semibold'
          : 'bg-[#121417] text-white font-semibold'
        : isDark
          ? 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
          : 'text-[#6b7280] hover:text-[#121417] hover:bg-[#eff1f4]'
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
                isDark ? 'bg-[#22c55e]/15 text-[#22c55e]' : 'bg-[#ecfdf3] text-[#166534]'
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
          className="group inline-flex h-10 cursor-pointer items-center gap-3 self-start rounded-full bg-[#1d242c] pr-1.5 pl-4 text-xs font-semibold text-white shadow-[0_8px_20px_rgba(29,36,44,0.16)] transition hover:bg-[#27303a] dark:bg-[#eceae4] dark:text-[#1d242c] dark:hover:bg-white lg:self-auto"
        >
          <span className="inline-flex items-center gap-1.5">
            <Plus className="h-3.5 w-3.5 text-[#34d399] dark:text-[#1b7f52]" />
            {actionLabel}
          </span>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#34d399] text-[#111316] transition-transform group-hover:rotate-45 dark:bg-[#1b7f52] dark:text-white">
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
            isDark ? 'bg-[#141619]' : 'bg-white'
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
              isDark ? 'bg-[#141619]' : 'bg-white'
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
    green: 'bg-[#e6f4ed] text-[#16603f] dark:bg-[#34d399]/15 dark:text-[#34d399]',
    amber: 'bg-[#faefe6] text-[#9a5226] dark:bg-[#e39a62]/15 dark:text-[#e39a62]',
    rose: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
    neutral: 'bg-[#eae7df] text-[#334155] dark:bg-white/10 dark:text-slate-300',
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles[tone]}`}>
      {label}
    </span>
  );
}
