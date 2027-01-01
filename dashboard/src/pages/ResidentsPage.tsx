import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader, useAdminTheme } from '../components/AdminPrimitives';
import { useAdmin } from '../lib/admin-context';
import { apiFetch, formatDateTime } from '../lib/api';

const labels = {pending: 'Menunggu persetujuan', active: 'Aktif', rejected: 'Ditolak'};
type Status = keyof typeof labels;
type Account = {id:string; full_name:string; email:string; status:Status; created_at:string};
const notices = {billing:'Tagihan IPL', community:'Pengumuman kawasan', estate:'Informasi hunian'};
type Kind = keyof typeof notices;
const limit = 25;

export function ResidentsPage() {
  const { hasPermission, confirmAction, showToast } = useAdmin();
  const { card, pillBtn, input } = useAdminTheme();
  const [filter, setFilter] = useState<Status>('pending');
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>('community');
  const seq = useRef(0);
  const canReview = hasPermission('residents:write');

  const load = useCallback(async () => {
    const current = ++seq.current;
    setError('');
    setLoading(true);
    try {
      const result = await apiFetch<Account[]>('/api/v1/admin/residents/accounts?status='+filter+'&limit='+(limit+1)+'&offset='+offset);
      if (seq.current !== current) return;
      if (!result.length && offset > 0) setOffset(Math.max(0,offset-limit));
      setItems(result);
    } catch (e) {
      if (current === seq.current) setError(e instanceof Error ? e.message : 'Data penghuni belum tersedia.');
    } finally {
      if (current === seq.current) setLoading(false);
    }
  }, [filter, offset]);

  useEffect(() => { void load(); return () => {seq.current++;}; }, [load]);

  const act = async (user: Account, action:'approve'|'reject'|'push') => {
    if (busy || !canReview) return;
    const push = action === 'push';
    const name = push ? 'Kirim notifikasi' : action === 'approve' ? 'Setujui akun' : 'Tolak akun';
    const ok = await confirmAction({
      title:name+'?',
      description: user.full_name+' ('+user.email+'). '+(push
        ? 'Kirim “'+notices[kind]+'” ke perangkat aktif yang mengizinkan kategori ini.'
        : action === 'approve' ? 'Pengguna dapat masuk. Verifikasi unit dilakukan terpisah.' : 'Pengguna tidak dapat masuk ke MyTKI.'),
      confirmLabel:name, cancelLabel:'Batal', tone:action==='reject'?'danger':'warning',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const path = '/api/v1/admin/residents/accounts/'+user.id;
      if (push) {
        const result=await apiFetch<{accepted:number;failed:number;expired:number}>('/api/v1/admin/residents/'+user.id+'/notifications',
          {method:'POST', body:JSON.stringify({kind})});
        showToast('Diterima Firebase '+result.accepted+' · Gagal '+result.failed+' · Token kedaluwarsa '+result.expired+'.');
      } else {
        await apiFetch<void>(path+'/review',{method:'POST',body:JSON.stringify({decision:action})});
        showToast(action==='approve'?'Akun disetujui.':'Akun ditolak.');
        await load();
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Permintaan gagal. Coba lagi.', 'error');
      if (!push) await load();
    } finally {setBusy(false);}
  };

  return <div className="space-y-5">
    <PageHeader title="Penghuni MyTKI" description="Tinjau akun yang telah memverifikasi email. Hak akses unit diperiksa secara terpisah." />
    <section className={card+' rounded-2xl p-4 sm:p-6'}>
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(labels) as Status[]).map(s=><button key={s} className={pillBtn(filter===s)}
          disabled={busy} aria-pressed={filter===s} onClick={()=>{setOffset(0);setFilter(s);}}>{labels[s]}</button>)}
        <button className={'ml-auto '+pillBtn(false)} onClick={load} disabled={loading||busy}>Muat ulang</button>
      </div>
      {filter==='active' && canReview && <label className="mt-5 block max-w-sm text-sm">Jenis notifikasi
        <select className={input} value={kind} disabled={busy} onChange={e=>setKind(e.target.value as Kind)}>
          {(Object.keys(notices) as Kind[]).map(k=><option key={k} value={k}>{notices[k]}</option>)}
        </select></label>}
      <div className="mt-4 divide-y divide-slate-400/20" aria-live="polite">
        {loading || error || !items.length ? <p className="py-8 text-sm">{loading?'Memuat akun…':error||'Belum ada akun pada daftar ini.'}</p>
        :items.slice(0,limit).map(a=><article key={a.id} className="flex flex-wrap justify-between items-center gap-3 py-4">
          <div className="min-w-0 break-words"><h3 className="font-semibold">{a.full_name}</h3>
            <p className="text-sm">{a.email}</p><p className="mt-1 text-xs opacity-70">Didaftarkan {formatDateTime(a.created_at)}</p>
          </div>
          {canReview && a.status==='pending' && <div className="flex items-center gap-3">
            <button className={pillBtn(false)+' text-red-600'} disabled={busy} onClick={()=>act(a,'reject')}>Tolak</button>
            <button className={pillBtn(true)} disabled={busy} onClick={()=>act(a,'approve')}>Setujui</button></div>}
          {canReview && a.status==='active' && <button className={pillBtn(true)} disabled={busy} onClick={()=>act(a,'push')}>Kirim notifikasi</button>}
        </article>)}
      </div>
      {!loading && !error && (offset>0||items.length>limit) && <div className="flex justify-between pt-4">
        <button className={pillBtn(false)} disabled={busy||!offset} onClick={()=>setOffset(offset-limit)}>Sebelumnya</button>
        <button className={pillBtn(false)} disabled={busy||items.length<=limit} onClick={()=>setOffset(offset+limit)}>Berikutnya</button>
      </div>}
    </section>
  </div>;
}
