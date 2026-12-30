import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, apiFetch, invalidateApiCache, setUnauthorizedHandler, type ApiErrorKind } from './api';
import type { AuthPrincipal, DashboardStats, LoginResponse } from './types';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
  createdAt: string;
  durationMs: number;
  retryAt?: number;
  retryTotalSec?: number;
  action?: ToastAction;
  exiting?: boolean;
}

export interface NotificationItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
  createdAt: string;
  retryAt?: number;
  retryTotalSec?: number;
  action?: ToastAction;
  read: boolean;
}

export interface ConfirmOptions {
  badgeText?: string;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'warning' | 'danger';
}

interface ActiveConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

export type DashboardPalette = 'blue' | 'green';

interface AdminContextValue {
  user: AuthPrincipal | null;
  authReady: boolean;
  authTransientError: string | null;
  authTransientKind: ApiErrorKind | null;
  authRetryAt: number | null;
  retrySessionCheck: () => void;
  isDark: boolean;
  toggleTheme: (origin?: { clientX: number; clientY: number }) => void;
  setDarkTheme: (val: boolean) => void;
  palette: DashboardPalette;
  setPalette: (next: DashboardPalette, origin?: { clientX: number; clientY: number }) => void;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string; retryAfterSeconds?: number }>;
  logout: () => Promise<void>;
  hasPermission: (perm: string) => boolean;
  stats: DashboardStats | null;
  refreshStats: () => Promise<DashboardStats | null>;
  publishingWebsite: boolean;
  publishWebsite: () => Promise<boolean>;
  publishPromptCount: number | null;
  dismissPublishPrompt: () => void;
  toasts: ToastItem[];
  showToast: (
    message: string,
    tone?: ToastItem['tone'],
    retryAfterSeconds?: number,
    action?: ToastAction,
  ) => void;
  navigateHandlerRef: { current: ((route: string) => void) | null };
  showTrashUndoToast: (itemLabel: string) => void;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
  pauseToasts: (paused: boolean) => void;
  notifications: NotificationItem[];
  unreadCount: number;
  bellPulse: boolean;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  clearNotifications: () => void;
  confirmDialog: ActiveConfirm | null;
  confirmAction: (opts: ConfirmOptions) => Promise<boolean>;
  resolveConfirm: (accepted: boolean) => void;
  onSessionCleared: (cb: (() => void) | null) => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function AdminProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthPrincipal | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authTransientError, setAuthTransientError] = useState<string | null>(null);
  const [authTransientKind, setAuthTransientKind] = useState<ApiErrorKind | null>(null);
  const [authRetryAt, setAuthRetryAt] = useState<number | null>(null);
  const [authCheckNonce, setAuthCheckNonce] = useState(0);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [publishingWebsite, setPublishingWebsite] = useState(false);
  const [publishPromptCount, setPublishPromptCount] = useState<number | null>(null);
  const prevPendingRef = useRef<number | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [bellPulse, setBellPulse] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ActiveConfirm | null>(null);
  const sessionClearedCb = useRef<(() => void) | null>(null);
  const navigateHandlerRef = useRef<((route: string) => void) | null>(null);
  const hadUserRef = useRef(false);
  const toastsPausedRef = useRef(false);
  const toastTimersRef = useRef<Map<string, { timer: number; remaining: number; startedAt: number }>>(new Map());
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('tki_dash_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [palette, setPaletteState] = useState<DashboardPalette>(() => {
    try {
      return localStorage.getItem('tki_dash_palette') === 'green' ? 'green' : 'blue';
    } catch {
      return 'blue';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem('tki_dash_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures in strict private browsers.
    }
  }, [isDark]);

  useEffect(() => {
    document.documentElement.dataset.palette = palette;
    try {
      localStorage.setItem('tki_dash_palette', palette);
    } catch {
      // Ignore storage failures in strict private browsers.
    }
  }, [palette]);

  const pulseBell = useCallback(() => {
    setBellPulse(false);
    window.requestAnimationFrame(() => {
      setBellPulse(true);
      window.setTimeout(() => setBellPulse(false), 680);
    });
  }, []);

  const parkToastIntoNotifications = useCallback((id: string) => {
    const entry = toastTimersRef.current.get(id);
    if (entry) {
      window.clearTimeout(entry.timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.map((item) => (item.id === id ? { ...item, exiting: true } : item)));
    pulseBell();
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 340);
  }, [pulseBell]);

  const dismissToast = useCallback((id: string) => {
    parkToastIntoNotifications(id);
  }, [parkToastIntoNotifications]);

  const clearToasts = useCallback(() => {
    toastTimersRef.current.forEach((entry) => window.clearTimeout(entry.timer));
    toastTimersRef.current.clear();
    setToasts((prev) => prev.map((item) => ({ ...item, exiting: true })));
    pulseBell();
    window.setTimeout(() => setToasts([]), 320);
  }, [pulseBell]);

  const scheduleToastDismiss = useCallback((id: string, delay: number) => {
    const timer = window.setTimeout(() => {
      parkToastIntoNotifications(id);
    }, Math.max(1200, delay));
    toastTimersRef.current.set(id, { timer, remaining: delay, startedAt: Date.now() });
  }, [parkToastIntoNotifications]);

  const pauseToasts = useCallback((paused: boolean) => {
    if (toastsPausedRef.current === paused) return;
    toastsPausedRef.current = paused;
    if (paused) {
      const now = Date.now();
      toastTimersRef.current.forEach((entry) => {
        window.clearTimeout(entry.timer);
        entry.remaining = Math.max(1500, entry.remaining - (now - entry.startedAt));
      });
    } else {
      const now = Date.now();
      toastTimersRef.current.forEach((entry, id) => {
        entry.startedAt = now;
        entry.timer = window.setTimeout(() => {
          parkToastIntoNotifications(id);
        }, Math.max(1500, entry.remaining));
      });
    }
  }, [parkToastIntoNotifications]);

  const showToast = useCallback(
    (
      message: string,
      tone: ToastItem['tone'] = 'success',
      retryAfterSeconds?: number,
      action?: ToastAction,
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const createdAt = new Date().toISOString();
      const retrySec = retryAfterSeconds && retryAfterSeconds > 0 ? Math.ceil(retryAfterSeconds) : undefined;
      const retryAt = retrySec ? Date.now() + retrySec * 1000 : undefined;
      const durationMs = action
        ? 10_000
        : retrySec
          ? Math.min(60_000, Math.max(12_000, retrySec * 1000))
          : tone === 'error'
            ? 10_000
            : tone === 'info'
              ? 6_500
              : 5_500;
      setToasts((prev) => [...prev.slice(-5), { id, tone, message, createdAt, durationMs, retryAt, retryTotalSec: retrySec, action }]);
      setNotifications((prev) => [{ id, tone, message, createdAt, retryAt, retryTotalSec: retrySec, action, read: false }, ...prev].slice(0, 30));
      if (toastsPausedRef.current) {
        toastTimersRef.current.set(id, { timer: 0, remaining: durationMs, startedAt: Date.now() });
      } else {
        scheduleToastDismiss(id, durationMs);
      }
    },
    [scheduleToastDismiss],
  );

  const showTrashUndoToast = useCallback(
    (itemLabel: string) => {
      showToast(
        `${itemLabel} disimpan di cache sementara & akan terhapus permanen dalam 7 hari jika tidak dikembalikan.`,
        'info',
        undefined,
        {
          label: 'Buka Riwayat',
          onClick: () => {
            try {
              sessionStorage.setItem('tki_audit_tab', 'trash');
            } catch {
              // ignore storage errors
            }
            navigateHandlerRef.current?.('audit');
          },
        },
      );
    },
    [showToast],
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const confirmAction = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmDialog((previous) => {
        previous?.resolve(false);
        return { ...opts, resolve };
      });
    });
  }, []);

  const resolveConfirm = useCallback((accepted: boolean) => {
    setConfirmDialog((current) => {
      current?.resolve(accepted);
      return null;
    });
  }, []);

  const onSessionCleared = useCallback((cb: (() => void) | null) => {
    sessionClearedCb.current = cb;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      const wasLoggedIn = hadUserRef.current;
      hadUserRef.current = false;
      prevPendingRef.current = null;
      setPublishPromptCount(null);
      setUser(null);
      setStats(null);
      sessionClearedCb.current?.();
      if (wasLoggedIn) {
        showToast('Sesi berakhir. Silakan masuk kembali.', 'info');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [showToast]);

  const refreshStats = useCallback(async () => {
    try {
      const data = await apiFetch<DashboardStats>('/api/v1/admin/dashboard/stats');
      const nextPending = data.syncState?.dirty ? (data.syncState.pending_changes || 1) : 0;
      if (prevPendingRef.current !== null && nextPending > prevPendingRef.current) {
        setPublishPromptCount(nextPending);
      } else if (nextPending === 0) {
        setPublishPromptCount(null);
      }
      prevPendingRef.current = nextPending;
      setStats(data);
      return data;
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        showToast('Akses statistik ditolak untuk peran ini.', 'info');
      } else if (err instanceof ApiError && err.status !== 401) {
        showToast(err.message, 'error', err.retryAfterSeconds);
      }
      return null;
    }
  }, [showToast]);

  const dismissPublishPrompt = useCallback(() => {
    setPublishPromptCount(null);
  }, []);

  const publishWebsite = useCallback(async () => {
    setPublishingWebsite(true);
    try {
      await apiFetch('/api/v1/admin/sync/publish', { method: 'POST', body: '{}' });
      setPublishPromptCount(null);
      prevPendingRef.current = 0;
      showToast('Perubahan berhasil diterbitkan ke website.');
      await refreshStats();
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal menerbitkan perubahan.',
        'error',
        err instanceof ApiError ? err.retryAfterSeconds : undefined,
      );
      return false;
    } finally {
      setPublishingWebsite(false);
    }
  }, [refreshStats, showToast]);

  const retrySessionCheck = useCallback(() => {
    setAuthTransientError(null);
    setAuthTransientKind(null);
    setAuthRetryAt(null);
    setAuthReady(false);
    setAuthCheckNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<AuthPrincipal>('/api/v1/auth/me')
      .then((profile) => {
        if (!active) return;
        hadUserRef.current = true;
        setAuthTransientError(null);
        setAuthTransientKind(null);
        setAuthRetryAt(null);
        setUser(profile);
        void refreshStats();
      })
      .catch((err) => {
        if (!active) return;
        // Only treat real 401/403 as logged out. Show distinct clear states for 429 vs offline vs server restart!
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          hadUserRef.current = false;
          setAuthTransientError(null);
          setAuthTransientKind(null);
          setAuthRetryAt(null);
          setUser(null);
        } else if (err instanceof ApiError && err.kind === 'rate_limit') {
          const waitSec = err.retryAfterSeconds ?? 60;
          setAuthTransientKind('rate_limit');
          setAuthRetryAt(Date.now() + waitSec * 1000);
          setAuthTransientError(err.message);
        } else if (err instanceof ApiError && err.kind === 'offline') {
          setAuthTransientKind('offline');
          setAuthRetryAt(null);
          setAuthTransientError(err.message);
        } else {
          setAuthTransientKind('server_error');
          setAuthRetryAt(null);
          setAuthTransientError(
            err instanceof Error
              ? err.message
              : 'Layanan sedang memuat ulang atau mengalami gangguan singkat. Silakan coba lagi.',
          );
        }
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, [refreshStats, authCheckNonce]);

  const login = useCallback(
    async (email: string, password: string) => {
      try {
        const res = await apiFetch<LoginResponse>(
          '/api/v1/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email: email.trim(), password }),
          },
          false,
        );
        hadUserRef.current = true;
        setUser({
          id: res.user.id,
          email: res.user.email,
          name: res.user.full_name,
          is_api_key: false,
          roles: res.user.roles,
          permissions: res.user.permissions,
        });
        void refreshStats();
        return { ok: true };
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Tidak dapat terhubung ke server API.';
        const retryAfterSeconds = err instanceof ApiError ? err.retryAfterSeconds : undefined;
        return { ok: false, error: msg, retryAfterSeconds };
      }
    },
    [refreshStats],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch<void>('/api/v1/auth/logout', { method: 'POST', body: '{}' }, false);
    } catch {
      // Clear local auth state even if network is offline.
    }
    hadUserRef.current = false;
    invalidateApiCache();
    setUser(null);
    setStats(null);
    sessionClearedCb.current?.();
  }, []);

  const hasPermission = useCallback(
    (perm: string) => {
      if (!user) return false;
      return user.permissions.includes('*') || user.permissions.includes(perm);
    },
    [user],
  );

  const toggleTheme = useCallback(
    (origin?: { clientX: number; clientY: number }) => {
      const next = !isDark;
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };

      const applyImmediate = () => {
        document.documentElement.classList.toggle('dark', next);
        setIsDark(next);
      };

      if (reduced || !doc.startViewTransition) {
        if (!reduced) {
          document.documentElement.classList.add('theme-transitioning');
          window.setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 380);
        }
        applyImmediate();
        return;
      }

      const x = origin?.clientX ?? window.innerWidth - 60;
      const y = origin?.clientY ?? 60;
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      try {
        const transition = doc.startViewTransition(() => {
          applyImmediate();
        });
        transition.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${maxRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 480,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                pseudoElement: '::view-transition-new(root)',
              },
            );
          })
          .catch(() => {
            // Fallback silently if view transition is interrupted.
          });
      } catch {
        applyImmediate();
      }
    },
    [isDark],
  );

  const setPalette = useCallback(
    (next: DashboardPalette, origin?: { clientX: number; clientY: number }) => {
      if (next === palette) return;
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };
      const apply = () => {
        document.documentElement.dataset.palette = next;
        setPaletteState(next);
      };
      if (reduced || !doc.startViewTransition) {
        if (!reduced) {
          document.documentElement.classList.add('theme-transitioning');
          window.setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 380);
        }
        apply();
        return;
      }
      const x = origin?.clientX ?? window.innerWidth / 2;
      const y = origin?.clientY ?? window.innerHeight / 2;
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );
      try {
        const transition = doc.startViewTransition(apply);
        transition.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${maxRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 420,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                pseudoElement: '::view-transition-new(root)',
              },
            );
          })
          .catch(() => {
            // ignore interrupted transition
          });
      } catch {
        apply();
      }
    },
    [palette],
  );

  const value = useMemo<AdminContextValue>(
    () => ({
      user,
      authReady,
      authTransientError,
      authTransientKind,
      authRetryAt,
      retrySessionCheck,
      isDark,
      toggleTheme,
      setDarkTheme: (val: boolean) => setIsDark(val),
      palette,
      setPalette,
      login,
      logout,
      hasPermission,
      stats,
      refreshStats,
      publishingWebsite,
      publishWebsite,
      publishPromptCount,
      dismissPublishPrompt,
      toasts,
      showToast,
      navigateHandlerRef,
      showTrashUndoToast,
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
      onSessionCleared,
    }),
    [
      user,
      authReady,
      authTransientError,
      authTransientKind,
      authRetryAt,
      retrySessionCheck,
      isDark,
      toggleTheme,
      palette,
      setPalette,
      login,
      logout,
      hasPermission,
      stats,
      refreshStats,
      publishingWebsite,
      publishWebsite,
      publishPromptCount,
      dismissPublishPrompt,
      toasts,
      showToast,
      navigateHandlerRef,
      showTrashUndoToast,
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
      onSessionCleared,
    ],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin harus dipakai di dalam AdminProvider');
  return ctx;
}
