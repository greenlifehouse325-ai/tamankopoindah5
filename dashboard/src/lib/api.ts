import { toFriendlyErrorMessage } from './error-messages';

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  constructor(status: number, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function parseRetryAfter(header: string | null, fallback: number): number {
  if (!header) return fallback;
  const trimmed = header.trim();
  const asNum = Number(trimmed);
  if (Number.isFinite(asNum) && asNum > 0) {
    return Math.min(900, Math.max(5, Math.ceil(asNum)));
  }
  const asDate = Date.parse(trimmed);
  if (!Number.isNaN(asDate)) {
    const diffSec = Math.ceil((asDate - Date.now()) / 1000);
    if (diffSec > 0) return Math.min(900, Math.max(5, diffSec));
  }
  return fallback;
}

type RefreshResult = { state: 'ok' | 'unauthorized' | 'retryable'; retryAfterSeconds?: number };
let refreshPromise: Promise<RefreshResult> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

const NO_REFRESH_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
]);

// Shared GET cache & in-flight request deduplicator prevents page switching
// (and React StrictMode double-mounts) from firing duplicate bursts and hitting 429.
const DEFAULT_GET_TTL_MS = 60_000;
const AUDIT_GET_TTL_MS = 15_000;
const apiGetCache = new Map<string, { ts: number; data: unknown }>();
const inFlightGets = new Map<string, Promise<unknown>>();

export function invalidateApiCache(prefix?: string) {
  if (!prefix) {
    apiGetCache.clear();
    return;
  }
  for (const key of apiGetCache.keys()) {
    if (key.startsWith(prefix)) {
      apiGetCache.delete(key);
    }
  }
}

function getCacheTtl(cleanPath: string): number {
  if (!cleanPath.startsWith('/api/v1/admin/')) return 0;
  if (cleanPath.startsWith('/api/v1/admin/audit-logs')) return AUDIT_GET_TTL_MS;
  return DEFAULT_GET_TTL_MS;
}

async function attemptRefresh(): Promise<RefreshResult> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
      .then((res): RefreshResult => {
        if (res.ok || res.status === 409) return { state: 'ok' };
        if (res.status === 429) {
          return { state: 'retryable', retryAfterSeconds: parseRetryAfter(res.headers.get('retry-after'), 60) };
        }
        if (res.status >= 500) {
          return { state: 'retryable', retryAfterSeconds: parseRetryAfter(res.headers.get('retry-after'), 15) };
        }
        return { state: 'unauthorized' };
      })
      .catch((): RefreshResult => ({ state: 'retryable', retryAfterSeconds: 10 }))
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

/**
 * Authenticated API client relying strictly on HttpOnly SameSite cookies (`credentials: 'include'`).
 * Auth tokens are never persisted in browser web storage (XSS defense).
 * Automatically deduplicates concurrent GETs and caches admin reads briefly to avoid 429 bursts.
 */
export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const cleanPath = path.split('?')[0] ?? path;
  const ttl = method === 'GET' ? getCacheTtl(cleanPath) : 0;

  if (ttl > 0 && retryOn401) {
    const cached = apiGetCache.get(path);
    if (cached && Date.now() - cached.ts < ttl) {
      return cached.data as T;
    }
    const existing = inFlightGets.get(path);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const execute = async (): Promise<T> => {
    const headers = new Headers(options.headers);
    if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });

    if (res.status === 401 && retryOn401 && !NO_REFRESH_PATHS.has(cleanPath)) {
      const refreshResult = await attemptRefresh();
      if (refreshResult.state === 'ok') {
        return apiFetch<T>(path, options, false);
      }
      if (refreshResult.state === 'unauthorized') {
        apiGetCache.clear();
        unauthorizedHandler?.();
      } else {
        throw new ApiError(
          429,
          'Server sedang membatasi permintaan sementara. Sesi Anda tetap aman, silakan ulangi setelah hitung mundur selesai.',
          refreshResult.retryAfterSeconds ?? 60,
        );
      }
    }

    if (res.status === 204) {
      if (method !== 'GET') apiGetCache.clear();
      return undefined as T;
    }

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      const rawMsg =
        typeof parsed === 'object' && parsed !== null && 'message' in parsed
          ? String((parsed as { message: unknown }).message)
          : `Permintaan gagal (HTTP ${res.status}).`;
      const friendly = toFriendlyErrorMessage(rawMsg, res.status);
      let retryAfterSeconds: number | undefined;
      if (res.status === 429 || rawMsg.toLowerCase().includes('terlalu banyak permintaan')) {
        retryAfterSeconds = parseRetryAfter(res.headers.get('retry-after'), 60);
      } else if (rawMsg.toLowerCase().includes('15 menit') || rawMsg.toLowerCase().includes('dikunci')) {
        retryAfterSeconds = parseRetryAfter(res.headers.get('retry-after'), 900);
      }
      throw new ApiError(res.status, friendly, retryAfterSeconds);
    }

    if (method !== 'GET') {
      apiGetCache.clear();
    } else if (ttl > 0) {
      apiGetCache.set(path, { ts: Date.now(), data: parsed });
    }

    return parsed as T;
  };

  if (ttl > 0 && retryOn401) {
    const promise = execute().finally(() => {
      inFlightGets.delete(path);
    });
    inFlightGets.set(path, promise);
    return promise;
  }

  return execute();
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function todayWibDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

/** Parses numbers cleanly accepting Indonesian comma decimals ("82,5" -> 82.5). */
export function parseLocaleDecimal(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return null;
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function assetPublicUrl(objectKey: string): string {
  const clean = objectKey.replace(/^\/+/, '');
  return `${API_BASE}/api/v1/storage/local/public/${clean
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
}

export function isValidMediaRef(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.includes('..') || trimmed.includes('\\')) return false;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return true;
  }
  return trimmed.startsWith('/') || /^[a-zA-Z0-9._/-]+$/.test(trimmed);
}
