import { toFriendlyErrorMessage } from './error-messages';

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type RefreshResult = 'ok' | 'unauthorized' | 'retryable';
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

async function attemptRefresh(): Promise<RefreshResult> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
      .then((res): RefreshResult => {
        if (res.ok || res.status === 409) return 'ok';
        if (res.status === 429 || res.status >= 500) return 'retryable';
        return 'unauthorized';
      })
      .catch((): RefreshResult => 'retryable')
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

/**
 * Authenticated API client relying strictly on HttpOnly SameSite cookies (`credentials: 'include'`).
 * Auth tokens are never persisted in browser web storage (XSS defense).
 */
export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const cleanPath = path.split('?')[0] ?? path;
  if (res.status === 401 && retryOn401 && !NO_REFRESH_PATHS.has(cleanPath)) {
    const refreshResult = await attemptRefresh();
    if (refreshResult === 'ok') {
      return apiFetch<T>(path, options, false);
    }
    if (refreshResult === 'unauthorized') {
      unauthorizedHandler?.();
    } else {
      throw new ApiError(
        429,
        'Server sedang membatasi permintaan sementara. Tunggu sebentar lalu coba lagi (sesi Anda tetap aman).',
      );
    }
  }

  if (res.status === 204) {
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
    throw new ApiError(res.status, toFriendlyErrorMessage(rawMsg, res.status));
  }

  return parsed as T;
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
