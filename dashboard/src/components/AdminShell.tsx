import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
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
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAdmin } from '../lib/admin-context';
import {
  clearAllLocalDrafts,
  formatDraftTime,
  getDismissedReminderSig,
  listSavedDrafts,
  setDismissedReminderSig,
} from '../lib/use-draft';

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
  | 'settings'
  | 'guide';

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
  { key: 'guide', label: 'Panduan & Bantuan', category: 'Bantuan', icon: BookOpen },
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
    publishPromptCount,
    dismissPublishPrompt,
    toasts,
    dismissToast,
    clearToasts,
    pauseToasts,
    notifications,
    unreadCount,
    bellPulse,
    markAllNotificationsRead,
    dismissNotification,
    clearNotifications,
    confirmDialog,
    confirmAction,
    resolveConfirm,
  } = useAdmin();

  const [isExpanded, setIsExpanded] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [clockText, setClockText] = useState('');
  const [dateText, setDateText] = useState('');
  const [toastsExpanded, setToastsExpanded] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [hiddenBellSig, setHiddenBellSig] = useState<string | null>(() => getDismissedReminderSig());
  const [draftTick, setDraftTick] = useState(0);
  const notifRef = useRef<HTMLDivElement | null>(null);

  const localDraftReminders = useMemo(
    () => (notifOpen || stats || draftTick >= 0 ? listSavedDrafts() : []),
    [notifOpen, stats, draftTick],
  );
  const pendingChangesCount = stats?.syncState?.dirty ? stats.syncState.pending_changes : 0;
  const bellReminderSig = `${pendingChangesCount}:${localDraftReminders.length}`;
  const showDirtyInBell = pendingChangesCount > 0 && hiddenBellSig !== bellReminderSig;
  const reminderCount = (showDirtyInBell ? 1 : 0) + localDraftReminders.length;
  const totalBellBadge = unreadCount + reminderCount;

  useEffect(() => {
    if (!notifOpen) return;
    const onDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [notifOpen]);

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
        if (notifOpen) {
          setNotifOpen(false);
          return;
        }
        if (publishPromptCount !== null) {
          dismissPublishPrompt();
          return;
        }
        setMobileOpen(false);
        setCmdOpen(false);
        setCmdQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog, resolveConfirm, notifOpen, publishPromptCount, dismissPublishPrompt]);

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
          <div className="flex h-[64px] w-full shrink-0 items-center justify-between gap-2 rounded-full bg-[#0f141a] px-4 text-white shadow-[0_10px_26px_rgba(15,20,26,0.22)] ring-1 ring-white/[0.08]">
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
                <span className="block truncate text-[11px] font-medium text-[#7dd3fc]">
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
            className="group flex h-[64px] w-[64px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/95 shadow-[0_10px_26px_rgba(18,20,23,0.2)] ring-4 ring-[#0f172a] transition hover:scale-[1.04]"
          >
            <img src="/images/tki-mark.webp" alt="TKI V" className="h-7 w-7 object-contain" />
          </button>
        )}

        {/* Main Black Sidebar Body (unchanged layout) */}
        <div
          className={`relative mt-3.5 flex min-h-0 flex-1 flex-col justify-between bg-[#0f141a] text-white shadow-[0_16px_38px_rgba(15,20,26,0.22)] ring-1 ring-white/[0.08] ${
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
                            ? 'bg-white font-bold text-[#0f172a] shadow-[0_6px_18px_rgba(0,0,0,0.22)]'
                            : 'font-medium text-white/70 hover:bg-white/[0.08] hover:text-white'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className={`h-[17px] w-[17px] shrink-0 ${isActive ? 'text-[#2563eb]' : ''}`} />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {badgeCount > 0 ? (
                          <span
                            className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isActive ? 'bg-[#2563eb] text-white' : 'bg-[#0ea5e9] text-white'
                            }`}
                          >
                            {badgeCount}
                          </span>
                        ) : isActive ? (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563eb]" />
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
                            isActive ? 'bg-white text-[#0f172a] shadow-md' : 'text-white/65 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <Icon className="h-[17px] w-[17px]" />
                        </span>
                        {badgeCount > 0 && (
                          <span className="absolute top-0.5 right-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#2563eb] px-1 text-[9px] font-bold text-white">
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
                  className="flex h-[38px] w-full items-center justify-between rounded-full px-3.5 text-[12px] font-medium text-[#7dd3fc] transition hover:bg-white/[0.08]"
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
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2563eb] text-xs font-extrabold text-white">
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
        isDark ? 'dark text-[#f8fafc]' : 'text-[#0f172a]'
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
                isDark ? 'bg-white/10 text-white' : 'bg-white text-[#0f172a] shadow-xs'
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
                  isDark ? 'bg-[#11161e] text-zinc-100' : 'bg-white text-[#0f172a]'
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
            {/* Notification Bell + Reminder Center */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label="Notifikasi & Pengingat"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) markAllNotificationsRead();
                }}
                className={`relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full shadow-[0_4px_18px_rgba(18,20,23,0.03)] transition ${
                  isDark ? 'bg-[#11161e] text-zinc-200 hover:text-white' : 'bg-white text-[#0f172a] hover:bg-[#f5f6f7]'
                }`}
              >
                <Bell className={`h-4 w-4 ${bellPulse ? 'animate-bell-ring text-[#2563eb] dark:text-[#38bdf8]' : ''}`} />
                {totalBellBadge > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#2563eb] px-1 text-[10px] font-bold text-white shadow-sm">
                    {totalBellBadge > 99 ? '99+' : totalBellBadge}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Panel Notifikasi & Pengingat"
                  className={`animate-modal-in absolute top-12 right-0 z-50 flex max-h-[72vh] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border shadow-2xl ${
                    isDark ? 'border-white/10 bg-[#11161e] text-zinc-100' : 'border-black/10 bg-white text-[#0f172a]'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
                    <p className="text-xs font-bold">Notifikasi</p>
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={clearNotifications}
                        className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400"
                      >
                        Hapus semua
                      </button>
                    )}
                  </div>

                  <div className="overflow-y-auto p-3 space-y-3">
                    {reminderCount > 0 && (
                      <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/80 p-3 dark:border-sky-400/25 dark:bg-sky-500/12">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[10.5px] font-bold tracking-wide text-blue-800 uppercase dark:text-sky-200">
                            Pengingat Aktif ({reminderCount})
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setDismissedReminderSig(bellReminderSig);
                              setHiddenBellSig(bellReminderSig);
                              if (localDraftReminders.length > 0) {
                                clearAllLocalDrafts();
                                setDraftTick((v) => v + 1);
                              }
                            }}
                            className="cursor-pointer text-[10.5px] font-semibold text-blue-700 hover:underline dark:text-sky-300"
                          >
                            Bersihkan semua
                          </button>
                        </div>
                        {showDirtyInBell && (
                          <button
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onNavigate('overview');
                            }}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-[11.5px] font-semibold text-[#0f172a] hover:bg-sky-50 dark:bg-[#161c26] dark:text-slate-100"
                          >
                            <span>{pendingChangesCount} perubahan belum diterbitkan</span>
                            <span className="shrink-0 text-[10.5px] text-blue-600 dark:text-sky-400">Lihat</span>
                          </button>
                        )}
                        {localDraftReminders.map((d) => (
                          <button
                            key={d.scope}
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onNavigate(d.route);
                            }}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-left text-[11.5px] text-[#0f172a] hover:bg-sky-50 dark:bg-[#161c26] dark:text-slate-100"
                          >
                            <span className="min-w-0 truncate">
                              <strong>Draf {d.label}</strong> · {formatDraftTime(d.savedAt)}
                            </span>
                            <span className="shrink-0 text-[10.5px] font-semibold text-blue-600 dark:text-sky-400">Lanjut</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        Belum ada notifikasi.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {notifications.map((n) => (
                          <div
                            key={n.id}
                            className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-xs leading-snug dark:border-white/[0.07] dark:bg-white/[0.03]"
                          >
                            {n.tone === 'error' ? (
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                            ) : n.tone === 'info' ? (
                              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                            ) : (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="font-medium">{n.message}</p>
                              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                {formatDraftTime(n.createdAt)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => dismissNotification(n.id)}
                              aria-label="Hapus notifikasi"
                              className="shrink-0 cursor-pointer rounded-full p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-rose-600 dark:hover:bg-white/10"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className={`hidden h-10 cursor-pointer items-center gap-3 rounded-full px-4 text-xs shadow-[0_4px_18px_rgba(18,20,23,0.03)] transition sm:inline-flex ${
                isDark ? 'bg-[#11161e] text-zinc-300/70 hover:text-white' : 'bg-white text-[#6b7280] hover:text-[#0f172a]'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              <span>Cari menu...</span>
              <kbd className="rounded-md bg-[#0f172a]/10 px-1.5 py-0.5 text-[10px] font-bold dark:bg-white/10">
                Ctrl K
              </kbd>
            </button>

            <div
              className={`hidden h-10 items-center gap-2 rounded-full px-3.5 text-xs font-medium shadow-[0_4px_18px_rgba(18,20,23,0.03)] lg:flex ${
                isDark ? 'bg-[#11161e] text-zinc-300/80' : 'bg-white text-[#0f172a]'
              }`}
            >
              <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
              <span className="font-semibold tabular-nums">{clockText}</span>
              <span className="text-[#6b7280]/70">{dateText}</span>
            </div>
          </div>
        </header>

        <main className={`min-h-0 flex-1 overflow-y-auto px-4 pt-3 sm:px-6 lg:px-8 ${activeRoute === 'overview' ? 'pb-5' : 'pb-10'}`}>{children}</main>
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
              isDark ? 'border-white/10 bg-[#11161e] text-white' : 'border-[#0f172a]/10 bg-white text-[#0f172a]'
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
                    className="flex w-full cursor-pointer items-center justify-between rounded-2xl px-3 py-2.5 text-left text-xs font-semibold transition hover:bg-sky-50 hover:text-[#0f172a] dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-blue-600 dark:text-sky-400" />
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
              isDark ? 'border-white/10 bg-[#11161e] text-white' : 'border-[#0f172a]/10 bg-white text-[#0f172a]'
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
                className="cursor-pointer rounded-full bg-[#f5f6f7] px-4 py-2 text-xs font-semibold text-[#0f172a] transition hover:bg-[#e8eaee] dark:bg-white/10 dark:text-white"
              >
                {confirmDialog.cancelLabel ?? 'Batal'}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={`cursor-pointer rounded-full px-4 py-2 text-xs font-semibold transition ${
                  confirmDialog.tone === 'danger'
                    ? 'bg-rose-600 text-white hover:bg-rose-700'
                    : 'bg-[#0f172a] text-white hover:bg-[#1e293b] dark:bg-[#f8fafc] dark:text-[#0f172a] dark:hover:bg-white'
                }`}
              >
                {confirmDialog.confirmLabel ?? 'Lanjutkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* One-shot Publish Confirmation Pop-up (appears only after saving a change) */}
      {publishPromptCount !== null && hasPermission('content:write') && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center bg-[#090a0c]/50 p-4 backdrop-blur-xs"
          onClick={dismissPublishPrompt}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi terbitkan ke website"
            onClick={(e) => e.stopPropagation()}
            className={`animate-modal-in w-full max-w-sm rounded-[28px] border p-6 shadow-2xl ${
              isDark ? 'border-white/10 bg-[#11161e] text-white' : 'border-[#0f172a]/10 bg-white text-[#0f172a]'
            }`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-sky-500/15 dark:text-sky-400">
              <Rocket className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-[family-name:var(--font-display)] text-lg font-bold">
              Perubahan Tersimpan
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#526072] dark:text-zinc-300/75">
              Saat ini ada <strong>{publishPromptCount} perubahan</strong> yang siap tayang. Mau langsung terbitkan ke website sekarang, atau nanti saja?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={publishingWebsite}
                onClick={dismissPublishPrompt}
                className="cursor-pointer rounded-full bg-[#f1f5f9] px-4 py-2 text-xs font-semibold text-[#0f172a] hover:bg-[#e5e2d9] disabled:opacity-50 dark:bg-white/10 dark:text-white"
              >
                Nanti
              </button>
              <button
                type="button"
                disabled={publishingWebsite}
                onClick={() => void publishWebsite()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#0f172a] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1e293b] disabled:opacity-50 dark:bg-[#f8fafc] dark:text-[#0f172a]"
              >
                <Rocket className={`h-3.5 w-3.5 ${publishingWebsite ? 'animate-pulse' : ''}`} />
                {publishingWebsite ? 'Menerbitkan...' : 'Terbitkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stacked Bottom-Right Toast Deck (expands upward on hover, parks smoothly into Notification Bell) */}
      {toasts.length > 0 && (
        <div
          className="fixed right-5 bottom-5 z-[70] flex w-[min(410px,calc(100vw-32px))] flex-col-reverse items-end"
          onMouseEnter={() => {
            setToastsExpanded(true);
            pauseToasts(true);
          }}
          onMouseLeave={() => {
            setToastsExpanded(false);
            pauseToasts(false);
          }}
        >
          <div
            className="relative w-full"
            style={{
              height: toastsExpanded ? 'auto' : `${84 + Math.min(toasts.length - 1, 3) * 10}px`,
            }}
          >
            <div className={toastsExpanded ? 'flex max-h-[60vh] flex-col-reverse gap-2 overflow-y-auto pr-0.5' : 'relative h-full w-full'}>
              {toasts.map((t, idx) => {
                const fromNewest = toasts.length - 1 - idx;
                const scale = toastsExpanded ? 1 : Math.max(0.9, 1 - fromNewest * 0.04);
                const translateY = toastsExpanded ? 0 : -Math.min(fromNewest, 3) * 10;
                const zIndex = 70 - fromNewest;
                const hiddenDeep = !toastsExpanded && fromNewest > 3;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => dismissToast(t.id)}
                    style={
                      toastsExpanded
                        ? undefined
                        : {
                            position: 'absolute',
                            right: 0,
                            bottom: 0,
                            width: '100%',
                            transform: `translateY(${translateY}px) scale(${scale})`,
                            transformOrigin: 'bottom center',
                            zIndex,
                            opacity: hiddenDeep ? 0 : Math.max(0.55, 1 - fromNewest * 0.16),
                            pointerEvents: fromNewest === 0 ? 'auto' : 'none',
                          }
                    }
                    className={`flex w-full cursor-pointer items-start gap-2.5 rounded-2xl px-4 py-3 text-left text-xs leading-relaxed font-semibold shadow-xl transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      t.exiting ? 'animate-toast-fly' : 'animate-toast-enter'
                    } ${
                      t.tone === 'error'
                        ? 'border border-rose-400/40 bg-rose-600 text-white'
                        : t.tone === 'info'
                          ? 'border border-amber-400/50 bg-amber-400 text-[#1c1917]'
                          : 'border border-emerald-400/40 bg-emerald-600 text-white'
                    }`}
                  >
                    {t.tone === 'error' ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : t.tone === 'info' ? (
                      <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={t.tone === 'info' ? 'text-[#1c1917]' : 'text-white'}>
                        {t.message}
                      </p>
                      <p className="mt-0.5 text-[10px] font-medium opacity-80">
                        {formatDraftTime(t.createdAt)} · hover untuk jeda &amp; lihat semua
                      </p>
                    </div>
                    {!toastsExpanded && fromNewest === 0 && toasts.length > 1 && (
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        t.tone === 'info' ? 'bg-black/15 text-[#1c1917]' : 'bg-white/25 text-white'
                      }`}>
                        +{toasts.length - 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          {toastsExpanded && toasts.length > 1 && (
            <button
              type="button"
              onClick={clearToasts}
              className="mb-2 cursor-pointer rounded-full bg-[#0f172a] px-3 py-1 text-[10.5px] font-semibold text-white shadow-md hover:bg-[#1e293b] dark:bg-[#f8fafc] dark:text-[#0f172a]"
            >
              Simpan semua ke lonceng ({toasts.length})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
