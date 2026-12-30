import { ArrowDown, ArrowUp, ArrowUpRight, BookOpen, Check, Edit3, GripVertical, Palette, Plus, Trash2, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AdminModal } from '../components/AdminModal';
import { PageHeader, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import { DraftStatusBar } from '../components/DraftBanner';
import { useAdmin } from '../lib/admin-context';
import { API_BASE, apiFetch, parseLocaleDecimal } from '../lib/api';
import { clearDraft, loadDraft, useAutoSaveDraft } from '../lib/use-draft';
import type { MarketingContact, SiteSettings } from '../lib/types';

interface SiteSettingsDraft {
  name: string; tagline: string; phone: string; phoneHref: string; email: string;
  address: string; hoursText: string; instagram: string; maps: string;
  officeLat: string; officeLng: string; officeMapsUrl: string;
}

export function SettingsPage() {
  const { user, showToast, showTrashUndoToast, confirmAction, hasPermission, palette, setPalette } = useAdmin();
  const { card, input, label } = useAdminTheme();
  const canWrite = hasPermission('content:write');

  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneHref, setPhoneHref] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [hoursText, setHoursText] = useState('');
  const [instagram, setInstagram] = useState('');
  const [maps, setMaps] = useState('');
  const [officeLat, setOfficeLat] = useState('');
  const [officeLng, setOfficeLng] = useState('');
  const [officeMapsUrl, setOfficeMapsUrl] = useState('');
  const [contacts, setContacts] = useState<MarketingContact[]>([]);
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [editingContact, setEditingContact] = useState<MarketingContact | null>(null);
  const [editContactName, setEditContactName] = useState('');
  const [editContactPhone, setEditContactPhone] = useState('');
  const [editContactActive, setEditContactActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [siteLoaded, setSiteLoaded] = useState(false);
  const [siteDraftAt, setSiteDraftAt] = useState<string | null>(null);
  const [sitePending, setSitePending] = useState<{ savedAt: string; data: SiteSettingsDraft } | null>(() =>
    loadDraft<SiteSettingsDraft>('site_settings'),
  );

  const siteDraftData = useMemo<SiteSettingsDraft>(
    () => ({ name, tagline, phone, phoneHref, email, address, hoursText, instagram, maps, officeLat, officeLng, officeMapsUrl }),
    [name, tagline, phone, phoneHref, email, address, hoursText, instagram, maps, officeLat, officeLng, officeMapsUrl],
  );
  useAutoSaveDraft({
    enabled: canWrite && siteLoaded && sitePending === null,
    scope: 'site_settings',
    data: siteDraftData,
    hasContent: Boolean(name.trim() || phone.trim() || email.trim() || address.trim()),
    onSaved: setSiteDraftAt,
  });

  const load = useCallback(async () => {
    try {
      const site = await apiFetch<SiteSettings>('/api/site');
      setName(site.name);
      setTagline(site.tagline);
      setPhone(site.phone);
      setPhoneHref(site.phoneHref);
      setEmail(site.email);
      setAddress(site.address);
      setHoursText((site.hours ?? []).join('\n'));
      setInstagram(site.instagram);
      setMaps(site.maps);
      setOfficeLat(site.office_lat !== null && site.office_lat !== undefined ? String(site.office_lat) : '');
      setOfficeLng(site.office_lng !== null && site.office_lng !== undefined ? String(site.office_lng) : '');
      setOfficeMapsUrl(site.office_maps_url ?? '');
      setContacts(site.marketing ?? []);
      setSiteLoaded(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat pengaturan situs.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSite = async (e: FormEvent) => {
    e.preventDefault();
    const lat = officeLat.trim() ? parseLocaleDecimal(officeLat) : null;
    const lng = officeLng.trim() ? parseLocaleDecimal(officeLng) : null;
    if (officeLat.trim() && (lat === null || lat < -90 || lat > 90)) {
      showToast('Latitude kantor harus antara -90 sampai 90.', 'error');
      return;
    }
    if (officeLng.trim() && (lng === null || lng < -180 || lng > 180)) {
      showToast('Longitude kantor harus antara -180 sampai 180.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/v1/admin/site', {
        method: 'PUT',
        body: JSON.stringify({
          name: name.trim(),
          tagline: tagline.trim(),
          phone: phone.trim(),
          phoneHref: phoneHref.trim(),
          email: email.trim(),
          address: address.trim(),
          hours: hoursText
            .split('\n')
            .map((h) => h.trim())
            .filter(Boolean),
          instagram: instagram.trim(),
          maps: maps.trim(),
          office_lat: lat,
          office_lng: lng,
          office_maps_url: officeMapsUrl.trim() || null,
        }),
      });
      clearDraft('site_settings');
      setSitePending(null);
      setSiteDraftAt(null);
      showToast('Pengaturan situs diperbarui.');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const addContact = async (e: FormEvent) => {
    e.preventDefault();
    if (!newContactName.trim() || !newContactPhone.trim()) return;
    try {
      await apiFetch('/api/v1/admin/marketing-contacts', {
        method: 'POST',
        body: JSON.stringify({
          name: newContactName.trim(),
          phone: newContactPhone.trim(),
          sort_order: contacts.length,
          is_active: true,
        }),
      });
      setNewContactName('');
      setNewContactPhone('');
      showToast('Kontak marketing ditambahkan.');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah kontak.', 'error');
    }
  };

  const saveContactEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingContact) return;
    try {
      await apiFetch('/api/v1/admin/marketing-contacts', {
        method: 'POST',
        body: JSON.stringify({
          id: editingContact.id,
          name: editContactName.trim(),
          phone: editContactPhone.trim(),
          sort_order: editingContact.sort_order,
          is_active: editContactActive,
        }),
      });
      showToast('Kontak marketing diperbarui.');
      setEditingContact(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan kontak.', 'error');
    }
  };

  const reorderContacts = async (nextList: MarketingContact[]) => {
    if (reordering) return;
    const prevList = contacts;
    const normalized = nextList.map((item, idx) => ({ ...item, sort_order: idx }));
    setContacts(normalized);
    setReordering(true);
    try {
      for (const item of normalized) {
        await apiFetch('/api/v1/admin/marketing-contacts', {
          method: 'POST',
          body: JSON.stringify({
            id: item.id,
            name: item.name,
            phone: item.phone,
            sort_order: item.sort_order,
            is_active: item.is_active,
          }),
        });
      }
      showToast('Urutan kontak marketing diperbarui.');
      await load();
    } catch (err) {
      setContacts(prevList);
      showToast(err instanceof Error ? err.message : 'Gagal memindahkan urutan.', 'error');
    } finally {
      setReordering(false);
    }
  };

  const moveContact = async (index: number, dir: -1 | 1) => {
    const next = index + dir;
    if (next < 0 || next >= contacts.length || reordering) return;
    const copy = [...contacts];
    const [moved] = copy.splice(index, 1);
    copy.splice(next, 0, moved);
    await reorderContacts(copy);
  };

  const deleteContact = async (c: MarketingContact) => {
    const ok = await confirmAction({
      badgeText: 'Hapus',
      title: `Hapus "${c.name}"?`,
      description: 'Yakin ingin menghapus kontak ini?',
      confirmLabel: 'Ya',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/admin/marketing-contacts/${c.id}`, { method: 'DELETE' });
      showTrashUndoToast(`Kontak "${c.name}"`);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus kontak.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pengaturan & Sesi"
        description="Atur info kontak, alamat kantor, titik peta, jam buka, dan tim marketing."
      />

      <div className="grid gap-5 xl:grid-cols-3">
        <form onSubmit={(e) => void saveSite(e)} className={`space-y-4 rounded-[28px] p-6 xl:col-span-2 ${card}`}>
          <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Profil Situs Publik</h2>
          {canWrite && (
            <DraftStatusBar
              savedAt={siteDraftAt}
              pendingRestoreAt={sitePending?.savedAt ?? null}
              onRestore={() => {
                if (!sitePending) return;
                const d = sitePending.data;
                setName(d.name); setTagline(d.tagline); setPhone(d.phone); setPhoneHref(d.phoneHref);
                setEmail(d.email); setAddress(d.address); setHoursText(d.hoursText); setInstagram(d.instagram);
                setMaps(d.maps); setOfficeLat(d.officeLat); setOfficeLng(d.officeLng); setOfficeMapsUrl(d.officeMapsUrl);
                setSiteDraftAt(sitePending.savedAt); setSitePending(null);
              }}
              onDiscard={() => { clearDraft('site_settings'); setSitePending(null); setSiteDraftAt(null); }}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={label}>Nama Properti</label><input className={input} disabled={!canWrite} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className={label}>Tagline</label><input className={input} disabled={!canWrite} value={tagline} onChange={(e) => setTagline(e.target.value)} /></div>
            <div><label className={label}>Telepon Tampil</label><input className={input} disabled={!canWrite} value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div><label className={label}>Telepon Tautan (tel:)</label><input className={input} disabled={!canWrite} value={phoneHref} onChange={(e) => setPhoneHref(e.target.value)} /></div>
            <div><label className={label}>Email</label><input className={input} type="email" disabled={!canWrite} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div><label className={label}>Instagram URL</label><input className={input} disabled={!canWrite} value={instagram} onChange={(e) => setInstagram(e.target.value)} /></div>
          </div>
          <div><label className={label}>Alamat</label><input className={input} disabled={!canWrite} value={address} onChange={(e) => setAddress(e.target.value)} /></div>
          <div><label className={label}>Google Maps URL</label><input className={input} disabled={!canWrite} value={maps} onChange={(e) => setMaps(e.target.value)} /></div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className={label}>Latitude Kantor</label><input className={input} disabled={!canWrite} value={officeLat} onChange={(e) => setOfficeLat(e.target.value)} placeholder="-6.9696268" /></div>
            <div><label className={label}>Longitude Kantor</label><input className={input} disabled={!canWrite} value={officeLng} onChange={(e) => setOfficeLng(e.target.value)} placeholder="107.5514779" /></div>
            <div><label className={label}>URL Pin Peta Kantor</label><input className={input} disabled={!canWrite} value={officeMapsUrl} onChange={(e) => setOfficeMapsUrl(e.target.value)} placeholder="https://goo.gl/maps/..." /></div>
          </div>
          <div>
            <label className={label}>Jam Operasional (1 baris per jadwal)</label>
            <textarea className={input} rows={3} disabled={!canWrite} value={hoursText} onChange={(e) => setHoursText(e.target.value)} />
          </div>
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="cursor-pointer rounded-full bg-tki-ink px-6 py-2.5 text-xs font-semibold text-white hover:bg-tki-ink-hover disabled:opacity-50 dark:bg-white dark:text-tki-ink dark:hover:bg-white"
              >
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan Situs'}
              </button>
            </div>
          )}
        </form>

        <div className="space-y-4">
          <div className={`rounded-[24px] p-5 ${card}`}>
            <div className="flex items-center gap-2 text-tki-ink dark:text-white">
              <Palette className="h-4 w-4 text-tki-accent dark:text-tki-bright" />
              <h2 className="font-[family-name:var(--font-display)] text-sm font-bold">Palet Warna Dashboard</h2>
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-tki-muted dark:text-slate-400">
              Pilih nuansa warna panel admin. Perubahan langsung tersimpan otomatis di browser ini.
            </p>
            <div className="mt-3.5 grid grid-cols-1 gap-2.5">
              {(
                [
                  {
                    key: 'blue' as const,
                    title: 'Biru Modern (Default)',
                    desc: 'Putih, hitam & aksen biru dengan latar awan 3D.',
                    swatches: ['#0f2447', '#2563eb', '#38bdf8', '#eef6ff'],
                  },
                  {
                    key: 'green' as const,
                    title: 'Hijau Taman (Website)',
                    desc: 'Senada palet website utama Taman Kopo Indah.',
                    swatches: ['#1c332b', '#087948', '#506b43', '#f6f7f2'],
                  },
                ]
              ).map((opt) => {
                const active = palette === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={(e) => {
                      setPalette(opt.key, e);
                      showToast(`Palet warna diganti ke ${opt.title}.`);
                    }}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? 'border-tki-accent bg-tki-tint/80 shadow-xs dark:border-tki-bright dark:bg-tki-bright/10'
                        : 'border-slate-200 bg-white hover:border-tki-rule hover:bg-tki-tint/40 dark:border-white/10 dark:bg-white/[0.025] dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-tki-ink dark:text-white">{opt.title}</span>
                        {active && (
                          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-tki-accent text-white dark:bg-tki-bright dark:text-[#0b0f0d]">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-tki-muted dark:text-slate-400">
                        {opt.desc}
                      </p>
                      <div className="mt-2 flex items-center gap-1.5">
                        {opt.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-4 w-6 rounded-md border border-black/10"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`rounded-xl p-5 ${card}`}>
            <div className="flex items-center gap-2 text-tki-ink dark:text-white">
              <UserCheck className="h-4 w-4 text-tki-accent dark:text-tki-bright" />
              <span className="text-xs font-semibold">Sesi Aktif</span>
            </div>
            <h3 className="mt-2 font-[family-name:var(--font-display)] text-lg font-bold">{user?.name}</h3>
            <p className="text-xs text-tki-muted">{user?.email ?? 'API Key'}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(user?.roles ?? []).map((r) => (
                <StatusPill key={r} label={r.replace('_', ' ')} tone="green" />
              ))}
            </div>
            <p className="mt-4 text-[11px] font-medium text-tki-muted">Izin aktif</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {(user?.permissions ?? []).map((p) => (
                <span key={p} className="rounded-md border border-black/[0.06] bg-[#f1f5f9] px-2 py-0.5 font-mono text-[10px] dark:border-white/10 dark:bg-white/[0.06]">
                  {p}
                </span>
              ))}
            </div>
            {import.meta.env.DEV && (
              <a
                href={`${API_BASE}/api/docs`}
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#f1f5f9] px-3.5 py-2 text-xs font-semibold text-tki-ink transition-colors duration-150 hover:bg-[#e7e4db] dark:border-white/10 dark:bg-tki-elev-2 dark:text-white dark:hover:bg-white/10"
              >
                <BookOpen className="h-3.5 w-3.5 text-tki-accent dark:text-tki-bright" />
                Panduan Teknis
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Marketing Contacts */}
      <div className={`rounded-[28px] p-6 ${card}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold">Kontak Marketing</h2>
            <p className="mt-0.5 text-[11.5px] text-tki-muted dark:text-zinc-400">
              Tarik baris atau klik panah atas/bawah untuk mengatur urutan tampil di website.
            </p>
          </div>
          {reordering && (
            <span className="text-[11px] font-semibold text-tki-accent dark:text-tki-bright">Menyimpan urutan...</span>
          )}
        </div>
        <div className="mt-4 divide-y divide-tki-ink/[0.06] dark:divide-white/[0.06]">
          {contacts.length === 0 ? (
            <p className="py-4 text-xs text-tki-muted">Belum ada kontak marketing.</p>
          ) : (
            contacts.map((c, idx) => (
              <div
                key={c.id}
                draggable={canWrite && !reordering}
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => {
                  if (dragIdx !== null && dragIdx !== idx) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragIdx === null || dragIdx === idx) {
                    setDragIdx(null);
                    return;
                  }
                  const copy = [...contacts];
                  const [moved] = copy.splice(dragIdx, 1);
                  copy.splice(idx, 0, moved);
                  setDragIdx(null);
                  void reorderContacts(copy);
                }}
                onDragEnd={() => setDragIdx(null)}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-1 py-3 text-xs transition ${
                  dragIdx === idx ? 'bg-tki-tint/70 opacity-60 dark:bg-tki-bright/10' : ''
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {canWrite && (
                    <span className="cursor-grab text-[#8b949e] active:cursor-grabbing" title="Tarik untuk memindahkan">
                      <GripVertical className="h-4 w-4" />
                    </span>
                  )}
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#f1f5f9] text-[10px] font-bold tabular-nums text-tki-muted dark:bg-white/10 dark:text-zinc-300">
                    {idx + 1}
                  </span>
                  <span className="font-bold">{c.name}</span>
                  <span className="text-tki-muted">{c.phone}</span>
                  <StatusPill label={c.is_active ? 'Aktif' : 'Nonaktif'} tone={c.is_active ? 'green' : 'neutral'} />
                </div>
                {canWrite && (
                  <div className="flex items-center gap-1">
                    <button type="button" disabled={idx === 0 || reordering} onClick={() => void moveContact(idx, -1)} className="cursor-pointer rounded-full p-1.5 text-tki-muted hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10" aria-label="Naikkan urutan" title="Pindah ke atas">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" disabled={idx === contacts.length - 1 || reordering} onClick={() => void moveContact(idx, 1)} className="cursor-pointer rounded-full p-1.5 text-tki-muted hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10" aria-label="Turunkan urutan" title="Pindah ke bawah">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingContact(c);
                        setEditContactName(c.name);
                        setEditContactPhone(c.phone);
                        setEditContactActive(c.is_active);
                      }}
                      className="cursor-pointer rounded-full bg-[#f1f5f9] p-2 text-tki-ink dark:bg-white/10 dark:text-white"
                      aria-label="Edit kontak"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteContact(c)}
                      className="cursor-pointer rounded-full bg-rose-50 p-2 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                      aria-label="Hapus kontak"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {canWrite && (
          <form onSubmit={(e) => void addContact(e)} className="mt-4 grid gap-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label className={label}>Nama Marketing</label>
              <input className={input} required value={newContactName} onChange={(e) => setNewContactName(e.target.value)} placeholder="Mis. Rina Santoso" />
            </div>
            <div>
              <label className={label}>Nomor WhatsApp</label>
              <input className={input} required value={newContactPhone} onChange={(e) => setNewContactPhone(e.target.value)} placeholder="62812..." />
            </div>
            <button
              type="submit"
              className="inline-flex h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-tki-ink px-5 text-xs font-semibold text-white hover:bg-tki-ink-hover dark:bg-white dark:text-tki-ink dark:hover:bg-white"
            >
              <Plus className="h-4 w-4 text-tki-bright dark:text-tki-accent" />
              Tambah Kontak
            </button>
          </form>
        )}
      </div>

      <AdminModal open={editingContact !== null} title="Edit Kontak Marketing" onClose={() => setEditingContact(null)}>
        <form onSubmit={(e) => void saveContactEdit(e)} className="space-y-4">
          <div><label className={label}>Nama</label><input className={input} required value={editContactName} onChange={(e) => setEditContactName(e.target.value)} /></div>
          <div><label className={label}>Nomor WhatsApp</label><input className={input} required value={editContactPhone} onChange={(e) => setEditContactPhone(e.target.value)} /></div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input type="checkbox" checked={editContactActive} onChange={(e) => setEditContactActive(e.target.checked)} />
            Tampilkan di website
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditingContact(null)} className="cursor-pointer rounded-full bg-[#f1f5f9] px-4 py-2 text-xs font-semibold text-tki-ink dark:bg-white/10 dark:text-white">Batal</button>
            <button type="submit" className="cursor-pointer rounded-full bg-tki-ink px-5 py-2 text-xs font-semibold text-white dark:bg-white dark:text-tki-ink">Simpan</button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
