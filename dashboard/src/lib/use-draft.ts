import { useEffect, useRef } from 'react';

const DRAFT_PREFIX = 'tki_draft:';
const DISMISSED_REMINDER_KEY = 'tki_dismissed_reminder_sig';

export interface StoredDraft<T> {
  savedAt: string;
  data: T;
}

export function saveDraft<T>(scope: string, data: T): string | null {
  try {
    const savedAt = new Date().toISOString();
    const payload: StoredDraft<T> = { savedAt, data };
    window.localStorage.setItem(`${DRAFT_PREFIX}${scope}`, JSON.stringify(payload));
    return savedAt;
  } catch {
    return null;
  }
}

export function loadDraft<T>(scope: string): StoredDraft<T> | null {
  try {
    const raw = window.localStorage.getItem(`${DRAFT_PREFIX}${scope}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft<T>>;
    if (!parsed || typeof parsed.savedAt !== 'string' || !('data' in parsed)) {
      return null;
    }
    return { savedAt: parsed.savedAt, data: parsed.data as T };
  } catch {
    return null;
  }
}

export function clearDraft(scope: string): void {
  try {
    window.localStorage.removeItem(`${DRAFT_PREFIX}${scope}`);
  } catch {
    // Abaikan jika browser memblokir penyimpanan lokal.
  }
}

export function clearAllLocalDrafts(): number {
  let removed = 0;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(DRAFT_PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      window.localStorage.removeItem(key);
      removed += 1;
    }
  } catch {
    return removed;
  }
  return removed;
}

export function getDismissedReminderSig(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_REMINDER_KEY);
  } catch {
    return null;
  }
}

export function setDismissedReminderSig(sig: string | null): void {
  try {
    if (!sig) window.localStorage.removeItem(DISMISSED_REMINDER_KEY);
    else window.localStorage.setItem(DISMISSED_REMINDER_KEY, sig);
  } catch {
    // Abaikan jika browser memblokir penyimpanan lokal.
  }
}

export interface SavedDraftSummary {
  scope: string;
  label: string;
  route: 'clusters' | 'facilities' | 'articles' | 'resources' | 'models3d' | 'inquiries' | 'settings';
  savedAt: string;
}

function describeDraftScope(scope: string): { label: string; route: SavedDraftSummary['route'] } | null {
  if (scope.startsWith('article:')) return { label: scope === 'article:new' ? 'Artikel baru' : 'Edit artikel', route: 'articles' };
  if (scope.startsWith('cluster:')) return { label: scope === 'cluster:new' ? 'Klaster baru' : 'Edit klaster', route: 'clusters' };
  if (scope.startsWith('unit:')) return { label: scope.endsWith(':new') ? 'Tipe unit baru' : 'Edit tipe unit', route: 'clusters' };
  if (scope.startsWith('facility:')) return { label: scope === 'facility:new' ? 'Fasilitas baru' : 'Edit fasilitas', route: 'facilities' };
  if (scope.startsWith('model3d:')) return { label: scope === 'model3d:new' ? 'Model 3D baru' : 'Edit model 3D', route: 'models3d' };
  if (scope.startsWith('brochure:')) return { label: scope === 'brochure:new' ? 'Brosur baru' : 'Edit brosur', route: 'resources' };
  if (scope.startsWith('video:')) return { label: scope === 'video:new' ? 'Video baru' : 'Edit video', route: 'resources' };
  if (scope.startsWith('faq:')) return { label: scope === 'faq:new' ? 'FAQ baru' : 'Edit FAQ', route: 'resources' };
  if (scope.startsWith('inquiry:')) return { label: 'Catatan pesan masuk', route: 'inquiries' };
  if (scope === 'site_settings') return { label: 'Pengaturan situs', route: 'settings' };
  return null;
}

/**
 * Mengembalikan seluruh draf lokal yang belum disimpan ke server agar bisa ditampilkan sebagai pengingat.
 */
export function listSavedDrafts(): SavedDraftSummary[] {
  const result: SavedDraftSummary[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(DRAFT_PREFIX)) continue;
      const scope = key.slice(DRAFT_PREFIX.length);
      const info = describeDraftScope(scope);
      if (!info) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { savedAt?: unknown };
      if (typeof parsed.savedAt !== 'string') continue;
      result.push({ scope, label: info.label, route: info.route, savedAt: parsed.savedAt });
    }
  } catch {
    return [];
  }
  return result.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function formatDraftTime(iso: string): string {
  try {
    const dt = new Date(iso);
    const now = new Date();
    const sameDay =
      dt.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' }) ===
      now.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta' });
    const time = dt.toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
    });
    if (sameDay) return `pukul ${time}`;
    const date = dt.toLocaleDateString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
    });
    return `${date}, ${time}`;
  } catch {
    return 'baru saja';
  }
}

/**
 * Menyimpan draf formulir secara otomatis (debounce 450 ms) ke penyimpanan lokal browser
 * selama modal aktif dan tidak sedang menunggu konfirmasi pemulihan draf lama.
 */
export function useAutoSaveDraft<T>({
  enabled,
  scope,
  data,
  hasContent,
  onSaved,
}: {
  enabled: boolean;
  scope: string;
  data: T;
  hasContent: boolean;
  onSaved: (iso: string) => void;
}) {
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const firstRunRef = useRef(true);
  const lastScopeRef = useRef(scope);

  useEffect(() => {
    if (lastScopeRef.current !== scope) {
      lastScopeRef.current = scope;
      firstRunRef.current = true;
    }
    if (!enabled) {
      firstRunRef.current = true;
      return;
    }
    if (firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }
    if (!hasContent) return;

    const timer = window.setTimeout(() => {
      const iso = saveDraft(scope, data);
      if (iso) onSavedRef.current(iso);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [enabled, scope, data, hasContent]);
}
