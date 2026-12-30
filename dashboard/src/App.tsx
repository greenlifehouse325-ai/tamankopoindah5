import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell, type RouteKey } from './components/AdminShell';
import { AdminProvider, useAdmin } from './lib/admin-context';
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
  const { user, authReady, authTransientError, retrySessionCheck, hasPermission, onSessionCleared } = useAdmin();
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
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[#f4f9ff] text-[#0f172a] dark:bg-[#090d12] dark:text-[#f8fafc]">
        <Loader2 className="h-7 w-7 animate-spin text-[#2563eb] dark:text-[#38bdf8]" />
        <p className="text-xs font-medium text-[#526072] dark:text-slate-400">
          Memverifikasi sesi admin...
        </p>
      </div>
    );
  }

  if (authTransientError && !user) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[#f4f9ff] px-6 text-center text-[#0f172a] dark:bg-[#090d12] dark:text-[#f8fafc]">
        <div className="max-w-sm rounded-3xl border border-slate-200 bg-white p-7 shadow-sm dark:border-white/10 dark:bg-[#11161e]">
          <h1 className="font-[family-name:var(--font-display)] text-lg font-bold">
            Koneksi Dibatasi Sementara
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {authTransientError}
          </p>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Sesi login Anda tetap aman dan tidak perlu masuk ulang.
          </p>
          <button
            type="button"
            onClick={retrySessionCheck}
            className="mt-5 inline-flex h-10 cursor-pointer items-center justify-center rounded-full bg-[#0f172a] px-6 text-xs font-semibold text-white hover:bg-[#1e293b] dark:bg-white dark:text-[#0f172a]"
          >
            Coba Lagi
          </button>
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
