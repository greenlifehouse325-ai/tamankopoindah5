import { Clock, Loader2, RefreshCw, ServerOff, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell, type RouteKey } from './components/AdminShell';
import { AdminProvider, useAdmin } from './lib/admin-context';
import { formatCountdown, useCountdown } from './lib/use-countdown';
import { ArticlesPage } from './pages/ArticlesPage';
import { AuditPage } from './pages/AuditPage';
import { ClustersPage } from './pages/ClustersPage';
import { FacilitiesPage } from './pages/FacilitiesPage';
import { GuidePage } from './pages/GuidePage';
import { ResidentsPage } from './pages/ResidentsPage';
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
  residents: 'residents:read',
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
  'residents',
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
  const { user, authReady, authTransientError, authTransientKind, authRetryAt, retrySessionCheck, hasPermission, onSessionCleared } = useAdmin();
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
    const isRateLimit = authTransientKind === 'rate_limit';
    const isOffline = authTransientKind === 'offline';
    const iconBoxCls = isRateLimit
      ? 'bg-amber-100 text-amber-700 ring-amber-50 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-500/10'
      : isOffline
        ? 'bg-rose-100 text-rose-600 ring-rose-50 dark:bg-rose-500/20 dark:text-rose-400 dark:ring-rose-500/10'
        : 'bg-sky-100 text-sky-700 ring-sky-50 dark:bg-sky-500/20 dark:text-sky-300 dark:ring-sky-500/10';
    const heading = isRateLimit
      ? 'Terlalu Banyak Permintaan'
      : isOffline
        ? 'Server Belum Terjangkau'
        : 'Layanan Sedang Memuat Ulang';
    const subline = isRateLimit
      ? 'Ini batas keamanan normal. Sesi Anda tetap aman tanpa perlu login ulang.'
      : isOffline
        ? 'Pastikan koneksi internet atau layanan backend sedang berjalan, lalu coba lagi.'
        : 'Biasanya selesai dalam beberapa detik saat pembaruan server berlangsung.';

    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-tki-canvas px-6 text-center text-tki-ink dark:bg-tki-shell dark:text-white">
        <div className="tki-clay max-w-[390px] rounded-[30px] bg-white p-8 dark:bg-tki-elev-1">
          <div className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full ring-8 ${iconBoxCls}`}>
            {isRateLimit ? (
              <Clock className="h-8 w-8 stroke-[2.2]" />
            ) : isOffline ? (
              <WifiOff className="h-8 w-8 stroke-[2.2]" />
            ) : (
              <ServerOff className="h-8 w-8 stroke-[2.2]" />
            )}
          </div>
          <h1 className="font-[family-name:var(--font-display)] text-[20px] font-bold tracking-tight">
            {heading}
          </h1>
          <p className="mx-auto mt-2.5 max-w-[310px] text-[13px] leading-relaxed text-tki-muted dark:text-slate-300">
            {authTransientError}
          </p>
          <p className="mx-auto mt-2 max-w-[300px] text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
            {subline}
          </p>
          {isRateLimit && authRetryAt && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3.5 py-1.5 font-mono text-xs font-bold text-amber-800 tabular-nums dark:bg-amber-500/15 dark:text-amber-200">
              <Clock className="h-3.5 w-3.5" />
              {authWaitSec > 0 ? `Bisa dicoba lagi dalam ${formatCountdown(authWaitSec)}` : 'Siap dicoba lagi sekarang'}
            </div>
          )}
          <div className="mt-6">
            <button
              type="button"
              disabled={isRateLimit && authWaitSec > 0}
              onClick={retrySessionCheck}
              className="tki-clay-btn inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-tki-ink px-7 text-xs font-bold text-white transition hover:bg-tki-ink-hover disabled:cursor-not-allowed disabled:opacity-55 dark:bg-white dark:text-tki-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {isRateLimit && authWaitSec > 0 ? `Tunggu ${formatCountdown(authWaitSec)}` : 'Coba Lagi'}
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
      {effectiveRoute === 'residents' && <ResidentsPage />}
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
