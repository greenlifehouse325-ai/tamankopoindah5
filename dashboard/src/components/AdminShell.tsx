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
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAdmin } from '../lib/admin-context';
import { formatDraftTime, listSavedDrafts } from '../lib/use-draft';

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
  const notifRef = useRef<HTMLDivElement | null>(null);

  const localDraftReminders = useMemo(
    () => (notifOpen || stats ? listSavedDrafts() : []),
    [notifOpen, stats],
  );
  const reminderCount =
    (stats?.syncState?.dirty ? 1 : 0) + localDraftReminders.length;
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
                  isDark ? 'bg-[#141619] text-zinc-200 hover:text-white' : 'bg-white text-[#121417] hover:bg-[#f5f6f7]'
                }`}
              >
                <Bell className={`h-4 w-4 ${bellPulse ? 'animate-bell-ring text-[#c4713b] dark:text-[#e39a62]' : ''}`} />
                {totalBellBadge > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c4713b] px-1 text-[10px] font-bold text-white shadow-sm">
                    {totalBellBadge > 99 ? '99+' : totalBellBadge}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Panel Notifikasi & Pengingat"
                  className={`animate-modal-in absolute top-12 right-0 z-50 flex max-h-[72vh] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border shadow-2xl ${
                    isDark ? 'border-white/10 bg-[#141619] text-zinc-100' : 'border-black/10 bg-white text-[#1d242c]'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
                    <div>
                      <p className="text-xs font-bold">Notifikasi &amp; Pengingat</p>
                      <p className="text-[10.5px] text-[#5b646f] dark:text-zinc-400">
                        Pengingat draf &amp; riwayat peringatan terbaru
                      </p>
                    </div>
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={clearNotifications}
                        className="cursor-pointer text-[11px] font-semibold text-[#5b646f] hover:text-rose-600 dark:text-zinc-400"
                      >
                        Bersihkan
                      </button>
                    )}
                  </div>

                  <div className="overflow-y-auto p-3 space-y-3">
                    {reminderCount > 0 && (
                      <div className="space-y-1.5 rounded-xl border border-[#c4713b]/25 bg-[#faefe6] p-3 dark:border-[#e39a62]/30 dark:bg-[#e39a62]/12">
                        <p className="text-[10.5px] font-bold tracking-wide text-[#7c3f18] uppercase dark:text-[#f6c49d]">
                          Pengingat Aktif ({reminderCount})
                        </p>
                        {stats?.syncState?.dirty && (
                          <button
                            type="button"
                            onClick={() => {
                              setNotifOpen(false);
                              onNavigate('overview');
                            }}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-white/90 px-3 py-2 text-left text-[11.5px] font-semibold text-[#1d242c] hover:bg-white dark:bg-[#1c1f24] dark:text-zinc-100"
                          >
                            <span>{stats.syncState.pending_changes} perubahan belum diterbitkan</span>
                            <span className="shrink-0 text-[10.5px] text-[#1b7f52] dark:text-[#34d399]">Lihat</span>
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
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-white/90 px-3 py-2 text-left text-[11.5px] text-[#1d242c] hover:bg-white dark:bg-[#1c1f24] dark:text-zinc-100"
                          >
                            <span className="min-w-0 truncate">
                              <strong>Draf {d.label}</strong> · {formatDraftTime(d.savedAt)}
                            </span>
                            <span className="shrink-0 text-[10.5px] font-semibold text-[#1b7f52] dark:text-[#34d399]">Lanjut</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-[11.5px] text-[#5b646f] dark:text-zinc-400">
                        Belum ada notifikasi baru. Peringatan atau error yang lewat akan otomatis tersimpan di sini.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {notifications.map((n) => (
                          <div
                            key={n.id}
                            className="flex items-start gap-2.5 rounded-xl border border-black/[0.05] bg-[#fafbfc] p-3 text-[11.5px] leading-relaxed dark:border-white/[0.07] dark:bg-white/[0.03]"
                          >
                            {n.tone === 'error' ? (
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                            ) : n.tone === 'info' ? (
                              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c4713b]" />
                            ) : (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1b7f52] dark:text-[#34d399]" />
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="font-medium">{n.message}</p>
                              <p className="mt-0.5 text-[10px] text-[#5b646f] dark:text-zinc-400">
                                {formatDraftTime(n.createdAt)}
                              </p>
                            </div>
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

        <main className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-10 sm:px-6 lg:px-8">{children}</main>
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
              isDark ? 'border-white/10 bg-[#141619] text-white' : 'border-[#121417]/10 bg-white text-[#121417]'
            }`}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e6f4ed] text-[#1b7f52] dark:bg-[#34d399]/15 dark:text-[#34d399]">
              <Rocket className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-[family-name:var(--font-display)] text-lg font-bold">
              Perubahan Tersimpan
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5b646f] dark:text-zinc-300/75">
              Saat ini ada <strong>{publishPromptCount} perubahan</strong> yang siap tayang. Mau langsung terbitkan ke website sekarang, atau nanti saja?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={publishingWebsite}
                onClick={dismissPublishPrompt}
                className="cursor-pointer rounded-full bg-[#f1efe9] px-4 py-2 text-xs font-semibold text-[#1d242c] hover:bg-[#e5e2d9] disabled:opacity-50 dark:bg-white/10 dark:text-white"
              >
                Nanti
              </button>
              <button
                type="button"
                disabled={publishingWebsite}
                onClick={() => void publishWebsite()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1d242c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#27303a] disabled:opacity-50 dark:bg-[#eceae4] dark:text-[#1d242c]"
              >
                <Rocket className={`h-3.5 w-3.5 ${publishingWebsite ? 'animate-pulse' : ''}`} />
                {publishingWebsite ? 'Menerbitkan...' : 'Terbitkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stacked Top-Right Toast Deck (expands on hover, smoothly flies up into Notification Bell) */}
      {toasts.length > 0 && (
        <div
          className="fixed top-[72px] right-5 z-[70] flex w-[min(410px,calc(100vw-32px))] flex-col items-end"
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
              height: toastsExpanded ? 'auto' : `${88 + Math.min(toasts.length - 1, 3) * 10}px`,
            }}
          >
            <div className={toastsExpanded ? 'flex max-h-[60vh] flex-col gap-2 overflow-y-auto pr-0.5' : 'relative h-full w-full'}>
              {toasts.map((t, idx) => {
                const fromNewest = toasts.length - 1 - idx;
                const scale = toastsExpanded ? 1 : Math.max(0.9, 1 - fromNewest * 0.04);
                const translateY = toastsExpanded ? 0 : Math.min(fromNewest, 3) * 10;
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
                            top: 0,
                            width: '100%',
                            transform: `translateY(${translateY}px) scale(${scale})`,
                            transformOrigin: 'top center',
                            zIndex,
                            opacity: hiddenDeep ? 0 : Math.max(0.55, 1 - fromNewest * 0.16),
                            pointerEvents: fromNewest === 0 ? 'auto' : 'none',
                          }
                    }
                    className={`flex w-full cursor-pointer items-start gap-2.5 rounded-2xl px-4 py-3 text-left text-xs leading-relaxed font-semibold shadow-xl transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      t.exiting ? 'animate-toast-fly' : 'animate-toast-enter'
                    } ${
                      t.tone === 'error'
                        ? 'border border-rose-400/35 bg-rose-600 text-white'
                        : t.tone === 'info'
                          ? 'border border-white/10 bg-[#1d242c] text-white dark:border-black/10 dark:bg-[#eceae4] dark:text-[#1d242c]'
                          : 'border border-[#34d399]/25 bg-[#1d242c] text-[#34d399] dark:border-[#1b7f52]/25 dark:bg-[#eceae4] dark:text-[#1b7f52]'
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
                      <p className={t.tone === 'error' ? 'text-white' : 'text-white dark:text-[#1d242c]'}>
                        {t.message}
                      </p>
                      <p className="mt-0.5 text-[10px] font-medium opacity-75">
                        {formatDraftTime(t.createdAt)} · hover untuk jeda &amp; lihat semua
                      </p>
                    </div>
                    {!toastsExpanded && fromNewest === 0 && toasts.length > 1 && (
                      <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white dark:bg-black/10 dark:text-[#1d242c]">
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
              className="mt-2 cursor-pointer rounded-full bg-[#1d242c] px-3 py-1 text-[10.5px] font-semibold text-white shadow-md hover:bg-[#27303a] dark:bg-[#eceae4] dark:text-[#1d242c]"
            >
              Simpan semua ke lonceng ({toasts.length})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
