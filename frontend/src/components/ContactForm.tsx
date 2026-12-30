import { useEffect, useRef, useState, type SyntheticEvent } from 'react';

interface ContactInfo {
  email: string;
  whatsapp: string;
  instagram: string;
  phone: string;
  phoneHref: string;
  address: string;
  hours: string[];
  maps: string;
}
interface Props { contact: ContactInfo; clusters: { slug: string; name: string; category: string }[]; }
const interests = ['Pilihan rumah', 'Ruang usaha', 'Jadwal kunjungan', 'Pengelolaan kawasan'];

function requestKindFrom(selected: string[]): 'visit' | 'brochure' | 'general' {
  if (selected.includes('Jadwal kunjungan')) return 'visit';
  return 'general';
}

function Icon({ name, size = 18 }: { name: 'arrow' | 'right' | 'copy' | 'check'; size?: number }) {
  const paths = {
    arrow: 'M5 19 19 5M5 5h14v14',
    right: 'M3 12h18m-7-7 7 7-7 7',
    copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
    check: 'm4 12 5 5 11-11',
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function CopyButton({ text, label, iconOnly = false }: { text: string; label: string; iconOnly?: boolean }) {
  const [state, setState] = useState<'idle' | 'done' | 'manual'>('idle');
  useEffect(() => {
    if (state !== 'done') return;
    const timer = window.setTimeout(() => setState('idle'), 2200);
    return () => window.clearTimeout(timer);
  }, [state]);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setState('done'); }
    catch { setState('manual'); }
  }
  if (state === 'manual') return <textarea className="contact-copy-fallback" readOnly aria-label={label} value={text} autoFocus onFocus={event => event.target.select()} />;
  return <button type="button" className="contact-copy" aria-label={state === 'done' ? 'Tersalin' : label} title={label} onClick={copy}>
    <Icon name={state === 'done' ? 'check' : 'copy'} size={16} />
    <span className={iconOnly ? 'contact-sr-only' : undefined} aria-live="polite">{state === 'done' ? 'Tersalin' : label}</span>
  </button>;
}

export default function ContactForm({ contact, clusters }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [cluster, setCluster] = useState('');
  const [preview, setPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitState, setSubmitState] = useState<{ kind: 'idle' | 'ok' | 'error'; text: string }>({ kind: 'idle', text: '' });
  const [draftRestored, setDraftRestored] = useState(false);
  const draftLoaded = useRef(false);
  const draftHeading = useRef<HTMLHeadingElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const hasPreview = useRef(false);
  const plane = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const icon = plane.current;
    if (!icon) return;
    const observer = new IntersectionObserver(([entry]) => {
      icon.toggleAttribute('data-visible', entry.isIntersecting);
    });
    observer.observe(icon);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const topic = params.get('minat');
    const chosen = clusters.find(item => item.slug === (params.get('cluster') || topic));
    const visit = topic === 'kunjungan';
    if (visit) {
      setSelected(['Jadwal kunjungan']);
      setMessage(current => current || 'Saya ingin mengatur jadwal kunjungan' + (chosen ? ' ke ' + chosen.name : '') + '. Kapan saya bisa datang?');
    } else if (topic === 'pengelolaan') {
      setSelected(['Pengelolaan kawasan']);
    } else if (topic === 'usaha') {
      setSelected(['Ruang usaha']);
    } else if (topic === 'rumah') {
      setSelected(['Pilihan rumah']);
    }
    if (chosen) {
      setCluster(chosen.slug);
      if (visit) return;
      setSelected([chosen.category === 'commercial' ? 'Ruang usaha' : 'Pilihan rumah']);
      const type = params.get('tipe')?.trim().slice(0, 80);
      const unit = type ? 'tipe ' + type : 'unit yang tersedia';
      setMessage(current => current || `Saya ingin informasi ${unit} di ${chosen.name}.`);
    }
    if (!draftLoaded.current) {
      draftLoaded.current = true;
      try {
        const raw = window.localStorage.getItem('tki_contact_draft_v1');
        if (raw) {
          const d = JSON.parse(raw) as Partial<{ name: string; phone: string; email: string; message: string; selected: string[]; cluster: string }>;
          if (d && (d.name || d.phone || d.email || d.message)) {
            if (!visit && !chosen) {
              if (typeof d.message === 'string') setMessage(d.message);
              if (Array.isArray(d.selected)) setSelected(d.selected.filter((x): x is string => typeof x === 'string'));
              if (typeof d.cluster === 'string') setCluster(d.cluster);
            }
            if (typeof d.name === 'string') setName(d.name);
            if (typeof d.phone === 'string') setPhone(d.phone);
            if (typeof d.email === 'string') setEmail(d.email);
            setDraftRestored(true);
          }
        }
      } catch {
        // Abaikan jika localStorage diblokir.
      }
    }
  }, [clusters]);

  useEffect(() => {
    if (!draftLoaded.current) return;
    if (!name.trim() && !phone.trim() && !email.trim() && !message.trim()) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem('tki_contact_draft_v1', JSON.stringify({ name, phone, email, message, selected, cluster }));
      } catch {
        // Abaikan jika ruang penyimpanan penuh.
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [name, phone, email, message, selected, cluster]);

  function clearContactDraft() {
    try { window.localStorage.removeItem('tki_contact_draft_v1'); } catch { /* ignore */ }
    setName(''); setPhone(''); setEmail(''); setMessage(''); setSelected([]); setCluster(''); setDraftRestored(false);
  }

  useEffect(() => {
    if (preview) { draftHeading.current?.focus(); hasPreview.current = true; }
    else if (hasPreview.current) nameInput.current?.focus();
  }, [preview]);

  const clusterName = clusters.find(item => item.slug === cluster)?.name;
  const subject = `Pertanyaan Taman Kopo Indah dari ${name.trim()}`;
  const draft = [
    'Halo, tim Taman Kopo Indah.', '', message.trim(), '',
    ...(selected.length ? [`Keperluan: ${selected.join(', ')}`] : []),
    ...(clusterName ? [`Klaster: ${clusterName}`] : []),
    '', `Nama: ${name.trim()}`,
    ...(phone.trim() ? [`WhatsApp: ${phone.trim()}`] : []),
    ...(email.trim() ? [`Email: ${email.trim()}`] : []),
  ].join('\n');
  const whatsapp = `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(draft)}`;
  const mailto = `mailto:${contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(draft)}`;

  async function submitInquiry(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanPhone = phone.trim();
    if (cleanPhone.length < 8 || cleanPhone.length > 22) {
      setSubmitState({ kind: 'error', text: 'Nomor WhatsApp harus 8 sampai 22 karakter.' });
      return;
    }
    if (!consent) {
      setSubmitState({ kind: 'error', text: 'Mohon centang persetujuan untuk menghubungi Anda.' });
      return;
    }
    setSubmitting(true);
    setSubmitState({ kind: 'idle', text: '' });
    try {
      const res = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: cleanPhone,
          email: email.trim() || undefined,
          interest: cluster || undefined,
          request: requestKindFrom(selected),
          message: message.trim(),
          consent: true,
          website,
        }),
      });
      if (res.status === 404 || res.status === 405 || (res.ok && !res.headers.get('Content-Type')?.includes('application/json'))) {
        throw new Error('Pesan belum terkirim. Kirim draf di bawah ini melalui WhatsApp atau email.');
      }
      if (!res.ok) {
        if (res.status === 429) {
          throw new Error('Terlalu banyak pesan dikirim dalam waktu singkat. Mohon tunggu sebentar atau hubungi kami lewat WhatsApp.');
        }
        if (res.status === 413) {
          throw new Error('Pesan terlalu panjang. Mohon persingkat isi pesan Anda lalu coba kembali.');
        }
        const body = await res.json().catch(() => null);
        const raw = typeof body?.message === 'string' ? body.message : '';
        const clean = /mime|json|http|csrf|origin|sql|payload|bytes|cursor/i.test(raw) ? '' : raw;
        throw new Error(clean || 'Pesan belum dapat dikirim saat ini. Anda tetap dapat mengirim draf di bawah lewat WhatsApp atau email.');
      }
      try { window.localStorage.removeItem('tki_contact_draft_v1'); } catch { /* ignore */ }
      setDraftRestored(false);
      setSubmitState({ kind: 'ok', text: 'Terima kasih, pesan Anda sudah diterima tim Taman Kopo Indah.' });
      setPreview(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Server sedang tidak terjangkau. Anda tetap dapat mengirim lewat WhatsApp atau email.';
      setSubmitState({ kind: 'error', text: msg });
      setPreview(true);
    } finally {
      setSubmitting(false);
    }
  }

  return <div className="contact-layout">
    <div className="contact-hello">
      <h2 id="contact-title" className="contact-greeting">Kirim <em>pesan</em>
        <svg ref={plane} className="contact-plane" viewBox="0 0 200 164" fill="none" aria-hidden="true">
          <path className="contact-route" d="M4 151C70 150 110 77 67 79C16 81 84 155 139 64" stroke="currentColor" strokeWidth="1.9" strokeDasharray="5 6" />
          <g className="contact-jet"><path d="M89 31L190 4L152 98L137 58Z" fill="#63874f" /><path d="M137 58L190 4L124 50L119 78Z" fill="#b9d0a4" /><path d="M119 78L137 58L143 72Z" fill="#344e2b" /></g>
        </svg>
      </h2>
      <div className="contact-email-line"><a href={`mailto:${contact.email}`}>{contact.email}</a><CopyButton text={contact.email} label="Salin email" iconOnly /></div>
      <div className="contact-socials">
        <a href={contact.instagram} target="_blank" rel="noopener noreferrer">Instagram <Icon name="arrow" size={16} /></a>
        <a href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noopener noreferrer">WhatsApp <Icon name="arrow" size={16} /></a>
      </div>
      <div className="contact-office">
        <a href="#lokasi">{contact.address}<Icon name="arrow" size={14} /></a>
        <a className="contact-office-phone" href={`tel:${contact.phoneHref}`}>{contact.phone}</a>
        <p>{contact.hours.map((hour, index) => <span key={index}>{index > 0 && <br />}{hour}</span>)}</p>
      </div>
    </div>
    <div className="contact-brief" data-preview={preview}>
      {preview ? <>
        <h2 ref={draftHeading} tabIndex={-1}>{submitState.kind === 'ok' ? 'Pesan terkirim.' : 'Pesan Anda.'}</h2>
        <p role="status" aria-live="polite">{submitState.text || 'Untuk tim Taman Kopo Indah'}</p>
        <div className="contact-draft"><p>{draft}</p></div>
        <div className="contact-direct"><a className="contact-primary" href={whatsapp} target="_blank" rel="noopener noreferrer">Buka WhatsApp <Icon name="arrow" size={17} /></a><CopyButton text={draft} label="Salin pesan" /></div>
        <div className="contact-draft-links"><button type="button" onClick={() => setPreview(false)}>Ubah pesan</button><a href={mailto}>Buka email <Icon name="arrow" size={14} /></a></div>
      </> : <form onSubmit={submitInquiry}>
        {draftRestored && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', padding: '10px 14px', marginBottom: '14px', borderRadius: '12px', background: '#e7f4ec', color: '#174830', fontSize: '12.5px' }}>
            <span>Draf pesan Anda sebelumnya dipulihkan otomatis.</span>
            <button type="button" onClick={clearContactDraft} style={{ background: 'none', border: 0, padding: 0, color: '#174830', font: 'inherit', fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}>Hapus draf</button>
          </div>
        )}
        <div className="contact-form-pair">
          <label htmlFor="contact-name">Nama<input ref={nameInput} id="contact-name" name="name" required autoComplete="name" value={name} minLength={2} maxLength={100} onChange={event => { setName(event.target.value); event.target.setCustomValidity(event.target.value.trim().length >= 2 ? '' : 'Tulis nama minimal 2 karakter.'); }} /></label>
          <label htmlFor="contact-phone">WhatsApp<input id="contact-phone" name="phone" required type="tel" autoComplete="tel" value={phone} minLength={8} maxLength={22} placeholder="0812xxxxxxxx" onChange={event => { setPhone(event.target.value); event.target.setCustomValidity(event.target.value.trim().length >= 8 ? '' : 'Tulis nomor WhatsApp yang valid.'); }} /></label>
        </div>
        <label htmlFor="contact-email">Email <span>(opsional)</span><input id="contact-email" name="email" type="email" autoComplete="email" value={email} maxLength={254} onChange={event => setEmail(event.target.value)} /></label>
        <label htmlFor="contact-message">Pesan<textarea id="contact-message" name="message" required rows={3} minLength={10} maxLength={2000} value={message} placeholder={selected.includes('Pengelolaan kawasan') ? 'Tuliskan lokasi dan hal yang ingin disampaikan.' : selected.includes('Ruang usaha') ? 'Ceritakan kebutuhan ruang usaha Anda.' : 'Tanyakan rumah atau jadwal kunjungan.'} onChange={event => { setMessage(event.target.value); event.target.setCustomValidity(event.target.value.trim().length >= 10 ? '' : 'Tulis pesan setidaknya 10 karakter.'); }} /></label>
        <input type="text" name="website" value={website} onChange={event => setWebsite(event.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px' }} />
        <details>
          <summary>Tambahkan detail <span aria-hidden="true">+</span></summary>
          <fieldset><legend>Saya ingin membahas</legend><div className="contact-filters">{interests.map(item => <button key={item} type="button" aria-pressed={selected.includes(item)} onClick={() => setSelected(current => current.includes(item) ? current.filter(value => value !== item) : [...current, item])}>{item}</button>)}</div></fieldset>
          <label className="contact-cluster-label" htmlFor="contact-cluster">Klaster <span>(opsional)</span><select id="contact-cluster" name="cluster" value={cluster} onChange={event => setCluster(event.target.value)}><option value="">Belum memilih</option>{clusters.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
        </details>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', fontSize: '13px', marginTop: '14px', cursor: 'pointer' }}>
          <input type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)} style={{ width: 'auto', marginTop: '3px' }} />
          <span>Saya bersedia dihubungi tim pemasaran Taman Kopo Indah terkait pesan ini sesuai <button type="button" data-open-privacy onClick={event => { event.preventDefault(); event.stopPropagation(); window.dispatchEvent(new CustomEvent('tki:open-privacy', { detail: { trigger: event.currentTarget } })); }} style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer' }}>Kebijakan Privasi</button>.</span>
        </label>
        {submitState.kind === 'error' && <p role="alert" style={{ color: '#991b1b', fontSize: '13px', marginTop: '10px' }}>{submitState.text}</p>}
        <div className="contact-form-submit">
          <button type="submit" disabled={submitting} className="contact-primary">{submitting ? 'Mengirim...' : 'Kirim pesan'} <Icon name="right" size={18} /></button>
        </div>
      </form>}
    </div>
  </div>;
}
