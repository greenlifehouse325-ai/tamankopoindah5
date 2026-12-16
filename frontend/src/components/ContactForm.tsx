import { useEffect, useRef, useState } from 'react';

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
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [cluster, setCluster] = useState('');
  const [preview, setPreview] = useState(false);
  const draftHeading = useRef<HTMLHeadingElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const hasPreview = useRef(false);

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
    }
    if (chosen) {
      setCluster(chosen.slug);
      if (visit) return;
      setSelected([chosen.category === 'commercial' ? 'Ruang usaha' : 'Pilihan rumah']);
      const type = params.get('tipe')?.trim().slice(0, 80);
      const unit = type ? 'tipe ' + type : 'unit yang tersedia';
      setMessage(current => current || `Saya ingin informasi ${unit} di ${chosen.name}.`);
    }
  }, [clusters]);
  useEffect(() => {
    if (preview) { draftHeading.current?.focus(); hasPreview.current = true; }
    else if (hasPreview.current) nameInput.current?.focus();
  }, [preview]);

  const clusterName = clusters.find(item => item.slug === cluster)?.name;
  const subject = `Pertanyaan Taman Kopo Indah dari ${name.trim()}`;
  const draft = [
    'Halo, tim Taman Kopo Indah.', '', message.trim(), '',
    ...(selected.length ? [`Keperluan: ${selected.join(', ')}`] : []),
    ...(clusterName ? [`Cluster: ${clusterName}`] : []),
    '', `Nama: ${name.trim()}`, `Email: ${email.trim()}`,
  ].join('\n');
  const whatsapp = `https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(draft)}`;
  const mailto = `mailto:${contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(draft)}`;

  return <div className="contact-layout">
    <div className="contact-hello">
      <h2 id="contact-title" className="contact-greeting">Mari <em>bicara<span>.</span></em>
        <svg className="contact-plane" viewBox="0 0 200 164" fill="none" aria-hidden="true">
          <path className="contact-route" d="M4 151C70 150 110 77 67 79C16 81 84 155 139 64" stroke="currentColor" strokeWidth="1.9" strokeDasharray="5 6" />
          <g className="contact-jet"><path d="M89 31L190 4L152 98L137 58Z" fill="#63874f" /><path d="M137 58L190 4L124 50L119 78Z" fill="#b9d0a4" /><path d="M119 78L137 58L143 72Z" fill="#344e2b" /></g>
        </svg>
      </h2>
      <div className="contact-email-line"><a href={`mailto:${contact.email}`}>{contact.email}</a><CopyButton text={contact.email} label="Salin email" iconOnly /></div>
      <div className="contact-socials">
        <a href={contact.instagram} target="_blank" rel="noopener">Instagram <Icon name="arrow" size={16} /></a>
        <a href={`https://wa.me/${contact.whatsapp}`} target="_blank" rel="noopener">WhatsApp <Icon name="arrow" size={16} /></a>
      </div>
      <div className="contact-office">
        <a href="#lokasi">{contact.address}<Icon name="arrow" size={14} /></a>
        <a className="contact-office-phone" href={`tel:${contact.phoneHref}`}>{contact.phone}</a>
        <p>{contact.hours.map((hour, index) => <span key={hour}>{index > 0 && <br />}{hour}</span>)}</p>
      </div>
    </div>
    <div className="contact-brief" data-preview={preview}>
      {preview ? <>
        <h2 ref={draftHeading} tabIndex={-1}>Pesan Anda.</h2>
        <p>Untuk tim Taman Kopo Indah</p>
        <div className="contact-draft"><p>{draft}</p></div>
        <div className="contact-direct"><a className="contact-primary" href={whatsapp} target="_blank" rel="noopener">Buka WhatsApp <Icon name="arrow" size={17} /></a><CopyButton text={draft} label="Salin pesan" /></div>
        <div className="contact-draft-links"><button type="button" onClick={() => setPreview(false)}>Ubah pesan</button><a href={mailto}>Buka email <Icon name="arrow" size={14} /></a></div>
      </> : <form onSubmit={event => { event.preventDefault(); setPreview(true); }}>
        <div className="contact-form-pair">
          <label htmlFor="contact-name">Nama<input ref={nameInput} id="contact-name" name="name" required autoComplete="name" value={name} minLength={2} maxLength={80} pattern={'.*\\S.*'} onChange={event => setName(event.target.value)} /></label>
          <label htmlFor="contact-email">Email<input id="contact-email" name="email" required type="email" autoComplete="email" value={email} maxLength={254} onChange={event => setEmail(event.target.value)} /></label>
        </div>
        <label htmlFor="contact-message">Pesan<textarea id="contact-message" name="message" required rows={3} minLength={10} maxLength={1500} value={message} placeholder={selected.includes('Pengelolaan kawasan') ? 'Tuliskan lokasi dan hal yang ingin disampaikan.' : selected.includes('Ruang usaha') ? 'Ceritakan kebutuhan ruang usaha Anda.' : 'Tanyakan rumah atau jadwal kunjungan.'} onChange={event => { setMessage(event.target.value); event.target.setCustomValidity(event.target.value.trim().length >= 10 ? '' : 'Tulis pesan setidaknya 10 karakter.'); }} /></label>
        <details>
          <summary>Tambahkan detail <span aria-hidden="true">+</span></summary>
          <fieldset><legend>Saya ingin membahas</legend><div className="contact-filters">{interests.map(item => <button key={item} type="button" aria-pressed={selected.includes(item)} onClick={() => setSelected(current => current.includes(item) ? current.filter(value => value !== item) : [...current, item])}>{item}</button>)}</div></fieldset>
          <label className="contact-cluster-label" htmlFor="contact-cluster">Cluster <span>(opsional)</span><select id="contact-cluster" name="cluster" value={cluster} onChange={event => setCluster(event.target.value)}><option value="">Belum memilih</option>{clusters.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
        </details>
        <div className="contact-form-submit"><button type="submit" className="contact-primary">Lihat pesan <Icon name="right" size={18} /></button></div>
      </form>}
    </div>
  </div>;
}
