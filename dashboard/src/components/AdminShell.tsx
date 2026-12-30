import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Box,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  HardDrive,
  Home,
  Info,
  Layers,
  LogOut,
  MapPin,
  Menu,
  MessageSquareText,
  Moon,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAdmin } from '../lib/admin-context';

export type RouteKey =
  | 'overview'
  | 'clusters'
  | 'facilities'
  | 'articles'
  | 'resources'
  | 'site-content'
  | 'media'
  | 'models3d'
  | 'inquiries'
  | 'audit'
  | 'settings';

interface NavItem {
  key: RouteKey;
  label: string;
  category: string;
  icon: typeof Home;
  badgeKey?: 'inquiriesNewCount';
  permission?: string;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'overview', label: 'Ringkasan', category: 'Utama', icon: Home },
  { key: 'clusters', label: 'Klaster & Rumah', category: 'Isi Website', icon: Building2, permission: 'content:read' },
  { key: 'facilities', label: 'Fasilitas', category: 'Isi Website', icon: MapPin, permission: 'content:read' },
  { key: 'articles', label: 'Berita & Promo', category: 'Isi Website', icon: Newspaper, permission: 'content:read' },
  { key: 'resources', label: 'Brosur, Video & FAQ', category: 'Isi Website', icon: FileText, permission: 'content:read' },
  { key: 'site-content', label: 'Konten Halaman', category: 'Isi Website', icon: Layers, permission: 'content:read' },
  { key: 'media', label: 'Foto & File', category: 'Media & 3D', icon: HardDrive, permission: 'media:read' },
  { key: 'models3d', label: 'Tur 3D', category: 'Media & 3D', icon: Box, permission: 'models3d:read' },
  { key: 'inquiries', label: 'Pesan Masuk', category: 'Layanan', icon: MessageSquareText, badgeKey: 'inquiriesNewCount', permission: 'inquiries:read' },
  { key: 'audit', label: 'Riwayat Aktivitas', category: 'Pengaturan', icon: ShieldCheck, permission: 'audit:read' },
  { key: 'settings', label: 'Pengaturan', category: 'Pengaturan', icon: Settings },
];

export function AdminShell({
  activeRoute,
  onNavigate,
  children,
}: {
  activeRoute: RouteKey;
  onNavigate: (route: RouteKey) => void;
  children: ReactNode;
}) {
  const {
    user,
    isDark,
    toggleTheme,
    logout,
    hasPermission,
    stats,
    publishingWebsite,
    publishWebsite,
    toasts,
    dismissToast,
    confirmDialog,
    confirmAction,
    resolveConfirm,
  } = useAdmin();

  const [isExpanded, setIsExpanded] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [clockText, setClockText] = useState('');
  const [docOpen, setDocOpen] = useState(false);
  const [dismissedPublishBar, setDismissedPublishBar] = useState(false);
  const dirtyCount = stats?.syncState?.dirty ? (stats.syncState.pending_changes || 1) : 0;

  useEffect(() => {
    if (dirtyCount === 0) setDismissedPublishBar(false);
  }, [dirtyCount]);
  const [dateText, setDateText] = useState('');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClockText(now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
      setDateText(now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', weekday: 'short' }));
    };
    updateClock();
    const timer = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        if (confirmDialog) {
          e.stopImmediatePropagation();
          resolveConfirm(false);
          return;
        }
        if (docOpen) {
          setDocOpen(false);
          return;
        }
        setMobileOpen(false);
        setCmdOpen(false);
        setCmdQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog, resolveConfirm, docOpen]);

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => !item.permission || hasPermission(item.permission)),
    [hasPermission],
  );

  const groupedNav = useMemo(() => {
    const map = new Map<string, NavItem[]>();
    for (const item of visibleNav) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [visibleNav]);

  const currentNav = visibleNav.find((n) => n.key === activeRoute) ?? NAV_ITEMS[0];
  const filteredCmd = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return visibleNav;
    return visibleNav.filter((i) => i.label.toLowerCase().includes(q) || i.category.toLowerCase().includes(q));
  }, [cmdQuery, visibleNav]);

  const firstName = user?.name.split(' ')[0] || 'Admin';
  const initials = (user?.name ?? 'AD')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const handleLogout = async () => {
    const ok = await confirmAction({
      badgeText: 'Konfirmasi Keluar',
      title: 'Keluar dari sesi Admin TKI?',
      description: 'Anda perlu masuk kembali untuk mengelola konten website setelah keluar.',
      confirmLabel: 'Ya, Keluar',
      cancelLabel: 'Batal',
      tone: 'warning',
    });
    if (!ok) return;
    await logout();
  };

  const renderSidebar = (isMobile = false) => {
    const expanded = isMobile ? true : isExpanded;
    return (
      <aside
        aria-label="Navigasi Admin"
        className={`relative z-30 flex h-full shrink-0 flex-col transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] select-none ${
          expanded ? 'w-[258px]' : 'w-[80px] items-center'
        }`}
      >
        {/* Top Detached Brand Capsule */}
        {expanded ? (
          <div className="flex h-[64px] w-full shrink-0 items-center justify-between gap-2 rounded-full bg-[#1d242c] px-4 text-white shadow-[0_10px_26px_rgba(29,36,44,0.18)]">
            <button
              type="button"
              onClick={() => onNavigate('overview')}
              className="flex min-w-0 cursor-pointer items-center gap-3 text-left"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/95 shadow-sm">
                <img src="/images/tki-mark.webp" alt="TKI V" className="h-6 w-6 object-contain" />
              </div>
              <div className="min-w-0 leading-tight">
                <span className="block truncate font-[family-name:var(--font-display)] text-[15px] font-extrabold tracking-tight text-white">
                  TAMAN KOPO
                </span>
                <span className="block truncate text-[11px] font-medium text-[#34d399]/90">
                  Panel Admin Website
                </span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => (isMobile ? setMobileOpen(false) : setIsExpanded(false))}
              title="Kecilkan Sidebar"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white/75 transition hover:bg-white/15 hover:text-white"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            title="Perluas Sidebar"
            className="group flex h-[64px] w-[64px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/95 shadow-[0_10px_26px_rgba(18,20,23,0.2)] ring-4 ring-[#121417] transition hover:scale-[1.04]"
          >
            <img src="/images/tki-mark.webp" alt="TKI V" className="h-7 w-7 object-contain" />
          </button>
        )}

        {/* Main Deep-Pine Sidebar Body */}
        <div
          className={`relative mt-3.5 flex min-h-0 flex-1 flex-col justify-between bg-[#1d242c] text-white shadow-[0_16px_38px_rgba(29,36,44,0.2)] ${
            expanded ? 'w-full rounded-[34px] pt-4 pb-3.5' : 'w-[74px] items-center rounded-full pt-4 pb-3.5'
          }`}
        >
          <nav className={`min-h-0 w-full flex-1 overflow-y-auto ${expanded ? 'px-3' : 'flex flex-col items-center'}`}>
            {groupedNav.map(([category, items], groupIdx) => (
              <div
                key={category}
                className={
                  expanded
                    ? groupIdx > 0
                      ? 'mt-2.5 border-t border-white/[0.08] pt-2.5'
                      : ''
                    : 'flex w-full flex-col items-center'
                }
              >
                {expanded ? (
                  <p className="mb-1 px-3.5 text-[10px] font-bold tracking-[0.12em] uppercase text-white/40">
                    {category}
                  </p>
                ) : (
                  groupIdx > 0 && <span className="my-1.5 h-px w-6 rounded-full bg-white/15" />
                )}

                <div className={expanded ? 'space-y-0.5' : 'flex w-full flex-col items-center gap-0.5'}>
                  {items.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.key === activeRoute;
                    const badgeCount = item.badgeKey ? (stats?.[item.badgeKey] ?? 0) : 0;

                    return expanded ? (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          onNavigate(item.key);
                          setMobileOpen(false);
                        }}
                        className={`flex h-[39px] w-full cursor-pointer items-center justify-between rounded-full px-3.5 text-[12.5px] transition-all duration-200 ${
                          isActive
                            ? 'bg-white font-bold text-[#121417] shadow-[0_6px_18px_rgba(0,0,0,0.22)]'
                            : 'font-medium text-white/70 hover:bg-white/[0.08] hover:text-white'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className={`h-[17px] w-[17px] shrink-0 ${isActive ? 'text-[#16a34a]' : ''}`} />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {badgeCount > 0 ? (
                          <span
                            className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isActive ? 'bg-[#22c55e] text-[#121417]' : 'bg-[#e89a4c] text-white'
                            }`}
                          >
                            {badgeCount}
                          </span>
                        ) : isActive ? (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#16a34a]" />
                        ) : null}
                      </button>
                    ) : (
                      <button
                        key={item.key}
                        type="button"
                        title={item.label}
                        onClick={() => onNavigate(item.key)}
                        className="relative flex h-[38px] w-full cursor-pointer items-center justify-center"
                      >
                        <span
                          className={`flex h-[34px] w-[34px] items-center justify-center rounded-full transition ${
                            isActive ? 'bg-white text-[#121417] shadow-md' : 'text-white/65 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <Icon className="h-[17px] w-[17px]" />
                        </span>
                        {badgeCount > 0 && (
                          <span className="absolute top-0.5 right-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c4713b] px-1 text-[9px] font-bold text-white">
                            {badgeCount > 99 ? '99+' : badgeCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {expanded && import.meta.env.DEV && (
              <div className="mt-3 border-t border-white/[0.08] pt-3">
                <a
                  href="/api/docs"
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-[38px] w-full items-center justify-between rounded-full px-3.5 text-[12px] font-medium text-[#22c55e] transition hover:bg-white/[0.08]"
                >
                  <span className="flex items-center gap-2.5">
                    <BookOpen className="h-4 w-4" />
                    Panduan Teknis
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            )}
          </nav>

          {/* Bottom Operator Pill */}
          {expanded ? (
            <div className="mx-3 mt-3 flex items-center justify-between rounded-full bg-white/[0.08] p-2 pr-2.5">
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#22c55e] text-xs font-extrabold text-[#121417]">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{firstName}</p>
                  <p className="truncate text-[10px] font-medium text-white/55">
                    {(user?.roles[0] ?? 'admin').replace('_', ' ')}
                  </p>
                </div>
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => toggleTheme(e)}
                  aria-label="Ganti tema"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/70 transition hover:bg-white/15 hover:text-white"
                >
                  {isDark ? <Sun key="sun-e" className="animate-theme-icon h-4 w-4" /> : <Moon key="moon-e" className="animate-theme-icon h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  aria-label="Keluar sesi"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-white/70 transition hover:bg-rose-500/25 hover:text-rose-200"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsExpanded(true)}
                aria-label="Perluas sidebar"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={(e) => toggleTheme(e)}
                aria-label="Ganti tema"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
              >
                {isDark ? <Sun key="sun-c" className="animate-theme-icon h-4 w-4" /> : <Moon key="moon-c" className="animate-theme-icon h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Keluar sesi"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/70 hover:bg-rose-500/20 hover:text-rose-200"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </aside>
    );
  };

  return (
    <div
      className={`tki-canvas-bg flex h-screen w-screen overflow-hidden font-sans ${
        isDark ? 'dark text-[#eceae4]' : 'text-[#1d242c]'
      }`}
    >
      <div className="hidden h-full shrink-0 py-4 pr-2 pl-5 md:block">{renderSidebar(false)}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/55 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 h-full p-3">{renderSidebar(true)}</div>
        </div>
      )}

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className={`flex h-10 w-10 items-center justify-center rounded-full md:hidden ${
                isDark ? 'bg-white/10 text-white' : 'bg-white text-[#121417] shadow-xs'
              }`}
            >
              <Menu className="h-4 w-4" />
            </button>

            {activeRoute === 'overview' ? (
              <div>
                <h1 className="font-[family-name:var(--font-display)] text-lg leading-tight font-bold tracking-tight sm:text-xl">
                  Halo, {firstName}
                </h1>
                <p className={`text-xs ${isDark ? 'text-zinc-400' : 'text-[#6b7280]'}`}>
                  Panel operasional Taman Kopo Indah
                </p>
              </div>
            ) : (
              <div
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs shadow-[0_4px_18px_rgba(18,20,23,0.03)] ${
                  isDark ? 'bg-[#141619] text-zinc-100' : 'bg-white text-[#121417]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onNavigate('overview')}
                  className="cursor-pointer font-medium text-[#6b7280] hover:opacity-80"
                >
                  Beranda
                </button>
                <span className="text-[#6b7280]/50">/</span>
                <span className="hidden text-[#6b7280] sm:inline">{currentNav.category}</span>
                <span className="hidden text-[#6b7280]/50 sm:inline">/</span>
                <span className="font-semibold">{currentNav.label}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {dirtyCount > 0 && hasPermission('content:write') && (
              <button
                type="button"
                disabled={publishingWebsite}
                onClick={() => void publishWebsite()}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#1b7f52] px-4 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(27,127,82,0.28)] transition hover:bg-[#166843] disabled:opacity-60 dark:bg-[#34d399] dark:text-[#111316]"
              >
                <Rocket className={`h-3.5 w-3.5 ${publishingWebsite ? 'animate-pulse' : ''}`} />
                <span>{publishingWebsite ? 'Menerbitkan...' : `Terbitkan (${dirtyCount})`}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className={`hidden h-10 cursor-pointer items-center gap-3 rounded-full px-4 text-xs shadow-[0_4px_18px_rgba(18,20,23,0.03)] transition sm:inline-flex ${
                isDark ? 'bg-[#141619] text-zinc-300/70 hover:text-white' : 'bg-white text-[#6b7280] hover:text-[#121417]'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              <span>Cari menu...</span>
              <kbd className="rounded-md bg-[#121417]/10 px-1.5 py-0.5 text-[10px] font-bold dark:bg-white/10">
                Ctrl K
              </kbd>
            </button>

            <div
              className={`hidden h-10 items-center gap-2 rounded-full px-3.5 text-xs font-medium shadow-[0_4px_18px_rgba(18,20,23,0.03)] lg:flex ${
                isDark ? 'bg-[#141619] text-zinc-300/80' : 'bg-white text-[#121417]'
              }`}
            >
              <Clock className="h-3.5 w-3.5 text-[#16a34a] dark:text-[#22c55e]" />
              <span className="font-semibold tabular-nums">{clockText}</span>
              <span className="text-[#6b7280]/70">{dateText}</span>
            </div>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-10 sm:px-6 lg:px-8">
          {children}
          <footer
            className={`mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-5 py-4 text-xs ${
              isDark
                ? 'border-white/[0.08] bg-[#141619]/85 text-zinc-400'
                : 'border-black/[0.07] bg-white/85 text-[#5b646f]'
            }`}
          >
            <div>
              <p className={`font-semibold ${isDark ? 'text-zinc-100' : 'text-[#1d242c]'}`}>
                Buku Panduan Admin &amp; Bantuan Developer
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                <span>Developer: <strong className={isDark ? 'text-zinc-200' : 'text-[#1d242c]'}>Arief Fajar</strong></span>
                <span aria-hidden="true">·</span>
                <a
                  href="https://wa.me/628814554581"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#1b7f52] hover:underline dark:text-[#34d399]"
                >
                  WA 0881-4554-581
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="https://instagram.com/arief.fajr"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#c4713b] hover:underline dark:text-[#f1b687]"
                >
                  IG @arief.fajr
                </a>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDocOpen(true)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-semibold transition ${
                  isDark
                    ? 'bg-[#eceae4] text-[#1d242c] hover:bg-white'
                    : 'bg-[#1d242c] text-white hover:bg-[#27303a]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Baca Dokumentasi Admin
              </button>
              <button
                type="button"
                onClick={() => onNavigate('media')}
                className={`cursor-pointer rounded-full border px-3.5 py-2 text-[11px] font-semibold transition ${
                  isDark
                    ? 'border-white/15 text-zinc-200 hover:bg-white/10'
                    : 'border-black/10 text-[#1d242c] hover:bg-[#f1efe9]'
                }`}
              >
                Panduan Upload File
              </button>
            </div>
          </footer>
        </main>
      </div>

      {/* Command Palette (Ctrl+K) */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#090a0c]/50 px-4 pt-24 backdrop-blur-xs"
          onClick={() => {
            setCmdOpen(false);
            setCmdQuery('');
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`animate-modal-in w-full max-w-md overflow-hidden rounded-[26px] border p-3 shadow-2xl ${
              isDark ? 'border-white/10 bg-[#141619] text-white' : 'border-[#121417]/10 bg-white text-[#121417]'
            }`}
          >
            <div className="flex items-center gap-2 rounded-2xl bg-[#f5f6f7] px-3.5 py-2.5 dark:bg-white/[0.06]">
              <Search className="h-4 w-4 text-[#6b7280]" />
              <input
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Lompat ke modul..."
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>
            <div className="mt-2 max-h-72 space-y-0.5 overflow-y-auto">
              {filteredCmd.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onNavigate(item.key);
                      setCmdOpen(false);
                      setCmdQuery('');
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-2xl px-3 py-2.5 text-left text-xs font-semibold transition hover:bg-[#ecfdf3] hover:text-[#121417] dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-[#16a34a] dark:text-[#22c55e]" />
                      {item.label}
                    </span>
                    <span className="text-[10px] font-medium text-[#6b7280]">{item.category}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Dialog */}
      {confirmDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#090a0c]/55 p-4 backdrop-blur-xs">
          <div
            className={`animate-modal-in w-full max-w-sm rounded-[28px] border p-6 shadow-2xl ${
              isDark ? 'border-white/10 bg-[#141619] text-white' : 'border-[#121417]/10 bg-white text-[#121417]'
            }`}
          >
            {confirmDialog.badgeText && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                {confirmDialog.badgeText}
              </span>
            )}
            <h3 className="mt-3 font-[family-name:var(--font-display)] text-lg font-bold">
              {confirmDialog.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#6b7280] dark:text-zinc-300/65">
              {confirmDialog.description}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="cursor-pointer rounded-full bg-[#f5f6f7] px-4 py-2 text-xs font-semibold text-[#121417] transition hover:bg-[#e8eaee] dark:bg-white/10 dark:text-white"
              >
                {confirmDialog.cancelLabel ?? 'Batal'}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition ${
                  confirmDialog.tone === 'danger'
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-[#1d242c] text-white hover:bg-[#27303a] dark:bg-[#eceae4] dark:text-[#1d242c] dark:hover:bg-white'
                }`}
              >
                {confirmDialog.confirmLabel ?? 'Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Documentation Modal */}
      {docOpen && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center bg-[#090a0c]/55 p-4 backdrop-blur-xs"
          onClick={() => setDocOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`animate-modal-in flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border shadow-2xl ${
              isDark ? 'border-white/10 bg-[#141619] text-zinc-100' : 'border-black/10 bg-white text-[#1d242c]'
            }`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div>
                <p className="text-[11px] font-semibold tracking-wide text-[#1b7f52] uppercase dark:text-[#34d399]">
                  Buku Panduan Admin
                </p>
                <h3 className="mt-0.5 font-[family-name:var(--font-display)] text-lg font-bold sm:text-xl">
                  Dokumentasi Penggunaan, Arti Log &amp; Kontak Developer
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDocOpen(false)}
                className="cursor-pointer rounded-full bg-[#f1efe9] px-3.5 py-1.5 text-xs font-semibold text-[#1d242c] hover:bg-[#e5e2d9] dark:bg-white/10 dark:text-white"
              >
                Tutup
              </button>
            </div>
            <div className="space-y-5 overflow-y-auto px-6 py-5 text-xs leading-relaxed">
              <section>
                <h4 className="text-sm font-bold">1. Alur Kerja Harian (Anti-Lupa)</h4>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[#5b646f] dark:text-zinc-300">
                  <li>Saat memilih foto/video/PDF di formulir mana pun, Anda bisa langsung memakai tab <strong>Upload Baru</strong> tanpa menutup formulir.</li>
                  <li>Semua ketikan otomatis tersimpan sebagai <strong>draf lokal</strong> (auto-save) di perangkat ini. Bila browser tertutup, buka kembali menunya lalu klik <strong>Lanjutkan Draf</strong>.</li>
                  <li>Periksa tampilan di panel <strong>Pratinjau</strong> di sebelah kanan formulir sebelum menekan simpan.</li>
                  <li>Buka menu <strong>Ringkasan</strong> untuk melihat pengingat bila masih ada draf, item belum diterbitkan, atau file menunggu verifikasi.</li>
                </ol>
              </section>

              <section>
                <h4 className="text-sm font-bold">2. Arti Istilah di Dashboard (Bahasa Sederhana)</h4>
                <ul className="mt-1.5 grid gap-1.5 text-[#5b646f] sm:grid-cols-2 dark:text-zinc-300">
                  <li><strong>Nama Tautan / Alamat URL (sebelumnya Slug):</strong> bagian alamat halaman website (misalnya <code>/cluster/gardenville</code>). Dibuat otomatis dari judul, jadi tidak perlu diubah kecuali perlu.</li>
                  <li><strong>Draf vs Publik:</strong> <em>Draf</em> hanya terlihat oleh admin di dashboard; <em>Publik</em> langsung tayang untuk pengunjung website.</li>
                  <li><strong>File 3D Utama vs Versi Ringan:</strong> file utama adalah bentuk 3D asli dari tim desain; versi ringan adalah versi hemat ukuran supaya cepat dibuka di HP.</li>
                  <li><strong>Cahaya &amp; Suasana 3D:</strong> gambar pendukung agar pencahayaan pagi/sore/malam di tur 3D terlihat lebih nyata.</li>
                  <li><strong>Pengalihan Alamat (Redirect):</strong> mengarahkan pengunjung dari link lama ke link baru supaya tidak muncul halaman kosong.</li>
                  <li><strong>Kode Laporan:</strong> nomor unik catatan saat terjadi kendala. Kirim nomor ini ke developer jika butuh pengecekan cepat.</li>
                </ul>
              </section>

              <section>
                <h4 className="text-sm font-bold">3. Format File yang Didukung</h4>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#5b646f] dark:text-zinc-300">
                  <li><strong>Foto, Banner Hero, Denah, Tekstur 3D:</strong> JPG, PNG, WebP, atau AVIF (disarankan WebP/JPG di bawah 2 MB).</li>
                  <li><strong>Brosur PDF:</strong> hanya file <code>.pdf</code>. File Word (<code>.docx/.doc</code>) atau Excel wajib diekspor ke PDF terlebih dahulu. Untuk sampul brosur, isi kolom <em>Poster / Gambar Sampul</em>.</li>
                  <li><strong>Video:</strong> MP4, WebM, atau MOV (disarankan MP4 H.264).</li>
                  <li><strong>Model 3D:</strong> <code>.bin</code>, <code>.glb</code>, <code>.gltf</code>, atau <code>.packed.bin/.gz</code> khusus tur 3D.</li>
                  <li><strong>Batas ukuran:</strong> maksimal 250 MB per file dan tidak boleh kosong.</li>
                </ul>
              </section>

              <section>
                <h4 className="text-sm font-bold">4. Arti Pesan di Riwayat Aktivitas (Log)</h4>
                <div className="mt-2 overflow-x-auto rounded-xl border border-black/[0.07] dark:border-white/10">
                  <table className="w-full text-left text-[11.5px]">
                    <thead className="bg-[#f7f6f2] dark:bg-white/[0.04]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Warna / Pesan Log</th>
                        <th className="px-3 py-2 font-semibold">Artinya</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05] text-[#5b646f] dark:divide-white/[0.06] dark:text-zinc-300">
                      <tr><td className="px-3 py-2 font-semibold text-[#16603f] dark:text-[#34d399]">Hijau · Berhasil masuk / Tambah / Terbitkan</td><td className="px-3 py-2">Aktivitas normal dan berhasil disimpan atau ditayangkan ke website.</td></tr>
                      <tr><td className="px-3 py-2 font-semibold text-[#9a5226] dark:text-[#f1b687]">Kuning · Mengubah data</td><td className="px-3 py-2">Admin memperbarui info yang sudah ada (klaster, artikel, kontak, atau urutan).</td></tr>
                      <tr><td className="px-3 py-2 font-semibold text-rose-600 dark:text-rose-300">Merah · Menghapus data</td><td className="px-3 py-2">Ada data atau file yang dihapus. Periksa pelaku &amp; waktunya jika dirasa tidak disengaja.</td></tr>
                      <tr><td className="px-3 py-2 font-semibold text-rose-600 dark:text-rose-300">Merah · Gagal masuk / Akun dikunci 15 mnt</td><td className="px-3 py-2">Ada percobaan salah kata sandi berulang. Sistem mengunci sementara agar akun tetap aman.</td></tr>
                      <tr><td className="px-3 py-2 font-semibold text-rose-600 dark:text-rose-300">Merah · Peringatan sesi lama dipakai ulang</td><td className="px-3 py-2">Indikasi sesi login lama digunakan kembali. Segera ganti kata sandi dan hubungi developer.</td></tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section>
                <h4 className="text-sm font-bold">5. Arti Pesan Error Umum &amp; Solusinya</h4>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#5b646f] dark:text-zinc-300">
                  <li><strong>File tidak bisa diunggah ke pilihan ini:</strong> jenis file tidak cocok (misalnya file Word dipilih pada Brosur PDF). Ekspor ke PDF dulu atau pilih kategori yang sesuai.</li>
                  <li><strong>Isi file tidak cocok / rusak:</strong> file hasil ganti nama ekstensi atau file terpotong. Ekspor ulang dari aplikasi aslinya.</li>
                  <li><strong>Sesi masuk berakhir:</strong> akun otomatis keluar karena lama tidak aktif. Cukup login kembali.</li>
                  <li><strong>Terlalu banyak percobaan:</strong> tunggu sekitar 1 menit lalu coba ulangi tindakan Anda.</li>
                </ul>
              </section>

              <section className="rounded-2xl border border-[#1b7f52]/20 bg-[#e6f4ed]/70 p-4 dark:border-[#34d399]/25 dark:bg-[#34d399]/10">
                <h4 className="text-sm font-bold text-[#144c33] dark:text-[#a8edd0]">6. Kontak Developer &amp; Bantuan Teknis</h4>
                <p className="mt-1 text-[#21593d] dark:text-zinc-200">
                  Jika ada bug, error yang tidak dipahami, lupa kata sandi, atau butuh fitur baru, hubungi:
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  <span className="rounded-full bg-white px-3.5 py-1.5 font-bold text-[#1d242c] shadow-xs dark:bg-[#1c1f24] dark:text-white">
                    Arief Fajar
                  </span>
                  <a
                    href="https://wa.me/628814554581"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1b7f52] px-4 py-1.5 font-semibold text-white hover:bg-[#166843] dark:bg-[#34d399] dark:text-[#111316]"
                  >
                    WhatsApp: 0881-4554-581
                  </a>
                  <a
                    href="https://instagram.com/arief.fajr"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#c4713b] px-4 py-1.5 font-semibold text-white hover:bg-[#a85f30]"
                  >
                    Instagram: @arief.fajr
                  </a>
                </div>
                <p className="mt-2.5 text-[11px] text-[#21593d]/85 dark:text-zinc-300">
                  Tip: sertakan screenshot layar serta <strong>Waktu</strong> / <strong>Kode Laporan</strong> dari menu Riwayat Aktivitas agar masalah cepat ditangani.
                </p>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Floating Instant Publish Bar (visible on every page except when dismissed) */}
      {dirtyCount > 0 && !dismissedPublishBar && hasPermission('content:write') && activeRoute !== 'overview' && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-[55] flex w-[calc(100vw-28px)] max-w-lg -translate-x-1/2 flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#1b7f52]/25 bg-[#1d242c] px-4 py-3 text-xs text-white shadow-2xl dark:border-[#34d399]/30 dark:bg-[#eceae4] dark:text-[#1d242c]"
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Rocket className="h-4 w-4 shrink-0 text-[#34d399] dark:text-[#1b7f52]" />
            Ada <strong>{dirtyCount} perubahan</strong> siap diterbitkan.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDismissedPublishBar(true)}
              className="cursor-pointer rounded-full px-3 py-1.5 text-[11px] font-semibold opacity-75 hover:opacity-100"
            >
              Nanti
            </button>
            <button
              type="button"
              disabled={publishingWebsite}
              onClick={() => void publishWebsite()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#34d399] px-4 py-1.5 text-[11px] font-bold text-[#111316] hover:bg-[#5ce0b0] disabled:opacity-50 dark:bg-[#1b7f52] dark:text-white"
            >
              {publishingWebsite ? 'Menerbitkan...' : 'Terbitkan Sekarang'}
            </button>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div className="pointer-events-none fixed right-5 bottom-5 z-[70] flex max-w-md flex-col gap-2">
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => dismissToast(t.id)}
            className={`pointer-events-auto flex cursor-pointer items-start gap-2.5 rounded-2xl px-4 py-3 text-left text-xs leading-relaxed font-semibold shadow-xl transition ${
              t.tone === 'error'
                ? 'bg-rose-600 text-white'
                : t.tone === 'info'
                  ? 'bg-[#1d242c] text-white dark:bg-[#eceae4] dark:text-[#1d242c]'
                  : 'bg-[#1d242c] text-[#34d399] dark:bg-[#eceae4] dark:text-[#1b7f52]'
            }`}
          >
            {t.tone === 'error' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : t.tone === 'info' ? (
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className={t.tone === 'error' ? 'text-white' : 'text-white dark:text-[#1d242c]'}>
              {t.message}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
