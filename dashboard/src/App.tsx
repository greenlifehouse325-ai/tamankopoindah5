import { Clock, Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell, type RouteKey } from './components/AdminShell';
import { AdminProvider, useAdmin } from './lib/admin-context';
import { formatCountdown, useCountdown } from './lib/use-countdown';
import { ArticlesPage } from './pages/ArticlesPage';
import { AuditPage } from './pages/AuditPage';
import { ClustersPage } from './pages/ClustersPage';
import { FacilitiesPage } from './pages/FacilitiesPage';
import { GuidePage } from './pages/GuidePage';
import { InquiriesPage } from './pages/InquiriesPage';
import { LoginPage } from './pages/LoginPage';
import { MediaPage } from './pages/MediaPage';
import { Models3dPage } from './pages/Models3dPage';
import { OverviewPage } from './pages/OverviewPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { SettingsPage } from './pages/SettingsPage';
import { SiteContentPage } from './pages/SiteContentPage';

const ROUTE_PERMISSION: Partial<Record<RouteKey, string>> = {
  clusters: 'content:read',
  facilities: 'content:read',
  articles: 'content:read',
  resources: 'content:read',
  'site-content': 'content:read',
  media: 'media:read',
  models3d: 'models3d:read',
  inquiries: 'inquiries:read',
  audit: 'audit:read',
};

const VALID_ROUTES = new Set<RouteKey>([
  'overview',
  'clusters',
  'facilities',
  'articles',
  'resources',
  'site-content',
  'media',
  'models3d',
  'inquiries',
  'audit',
  'settings',
  'guide',
]);

function readHashRoute(): RouteKey {
  const raw = window.location.hash.replace(/^#\/?/, '').trim() as RouteKey;
  return VALID_ROUTES.has(raw) ? raw : 'overview';
}

function DashboardRouter() {
  const { user, authReady, authTransientError, authRetryAt, retrySessionCheck, hasPermission, onSessionCleared } = useAdmin();
  const authWaitSec = useCountdown(authRetryAt);
  const [route, setRouteState] = useState<RouteKey>(() => readHashRoute());

  const setRoute = useCallback((next: RouteKey) => {
    setRouteState(next);
    const targetHash = next === 'overview' ? '#/' : `#/${next}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, []);

  useEffect(() => {
    const onHash = () => setRouteState(readHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    onSessionCleared(() => {
      setRouteState('overview');
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    });
    return () => onSessionCleared(null);
  }, [onSessionCleared]);

  const effectiveRoute = useMemo<RouteKey>(() => {
    const needed = ROUTE_PERMISSION[route];
    if (needed && !hasPermission(needed)) return 'overview';
    return route;
  }, [route, hasPermission]);

  if (!authReady) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-tki-canvas text-tki-ink dark:bg-tki-shell dark:text-white">
        <Loader2 className="h-7 w-7 animate-spin text-tki-accent dark:text-tki-bright" />
        <p className="text-xs font-medium text-tki-muted dark:text-slate-400">
          Memverifikasi sesi admin...
        </p>
      </div>
    );
  }

  if (authTransientError && !user) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-tki-canvas px-6 text-center text-tki-ink dark:bg-tki-shell dark:text-white">
        <div className="max-w-sm rounded-3xl border border-tki-rule bg-white p-7 shadow-sm dark:border-white/10 dark:bg-tki-elev-1">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
            <Clock className="h-5 w-5" />
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-lg font-bold">
            Koneksi Dibatasi Sementara
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-tki-muted dark:text-slate-300">
            {authTransientError}
          </p>
          <p className="mt-1.5 text-[11px] text-tki-muted dark:text-slate-400">
            Sesi login Anda tetap aman dan tidak perlu masuk ulang.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-tki-tint px-3.5 py-1.5 text-xs font-bold text-tki-ink tabular-nums dark:bg-white/10 dark:text-tki-bright">
            <Clock className="h-3.5 w-3.5" />
            {authWaitSec > 0 ? `Bisa dicoba lagi dalam ${formatCountdown(authWaitSec)}` : 'Siap dicoba lagi sekarang'}
          </div>
          <div className="mt-4">
            <button
              type="button"
              disabled={authWaitSec > 0}
              onClick={retrySessionCheck}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-tki-ink px-6 text-xs font-semibold text-white transition hover:bg-tki-ink-hover disabled:cursor-not-allowed disabled:opacity-55 dark:bg-tki-bright dark:text-[#0b0f0d]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {authWaitSec > 0 ? `Tunggu ${formatCountdown(authWaitSec)}` : 'Coba Lagi Sekarang'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AdminShell activeRoute={effectiveRoute} onNavigate={setRoute}>
      {effectiveRoute === 'overview' && <OverviewPage onNavigate={setRoute} />}
      {effectiveRoute === 'clusters' && <ClustersPage />}
      {effectiveRoute === 'facilities' && <FacilitiesPage />}
      {effectiveRoute === 'articles' && <ArticlesPage />}
      {effectiveRoute === 'resources' && <ResourcesPage />}
      {effectiveRoute === 'site-content' && <SiteContentPage />}
      {effectiveRoute === 'media' && <MediaPage onNavigate={setRoute} />}
      {effectiveRoute === 'models3d' && <Models3dPage />}
      {effectiveRoute === 'inquiries' && <InquiriesPage />}
      {effectiveRoute === 'audit' && <AuditPage />}
      {effectiveRoute === 'settings' && <SettingsPage />}
      {effectiveRoute === 'guide' && <GuidePage onNavigate={setRoute} />}
    </AdminShell>
  );
}

export function App() {
  return (
    <AdminProvider>
      <DashboardRouter />
    </AdminProvider>
  );
}

export default App;
