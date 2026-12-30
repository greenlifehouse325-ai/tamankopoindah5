import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Box,
  Building2,
  CheckCircle2,
  Code2,
  FileText,
  HardDrive,
  History,
  Instagram,
  Keyboard,
  Layers,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Newspaper,
  Rocket,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  UploadCloud,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader, StatusPill, useAdminTheme } from '../components/AdminPrimitives';
import type { RouteKey } from '../components/AdminShell';
import { ASSET_FORMAT_META } from '../lib/error-messages';
import type { AssetKind } from '../lib/types';

type SectionId = 'alur' | 'menu' | 'istilah' | 'format' | 'log' | 'error' | 'api' | 'kontak';

const QUICK_NAV: Array<{ id: SectionId; label: string }> = [
  { id: 'alur', label: 'Alur Kerja' },
  { id: 'menu', label: 'Fungsi Menu' },
  { id: 'istilah', label: 'Arti Istilah' },
  { id: 'format', label: 'Format File' },
  { id: 'log', label: 'Arti Log' },
  { id: 'error', label: 'Solusi Error' },
  { id: 'api', label: 'Documentation API' },
  { id: 'kontak', label: 'Kontak Developer' },
];

const API_ENDPOINTS: Array<{ method: 'GET' | 'POST' | 'PUT' | 'DELETE'; path: string; auth: string; desc: string }> = [
  { method: 'GET', path: '/api/health', auth: 'Publik', desc: 'Cek layanan API aktif.' },
  { method: 'GET', path: '/api/ready', auth: 'Publik', desc: 'Cek koneksi PostgreSQL & storage siap.' },
  { method: 'GET', path: '/api/v1/export/catalog', auth: 'Publik', desc: 'Snapshot katalog lengkap untuk website Astro.' },
  { method: 'GET', path: '/api/v1/models3d', auth: 'Publik', desc: 'Daftar model Tur 3D yang sudah berstatus publik.' },
  { method: 'POST', path: '/api/v1/inquiries', auth: 'Publik (5/mnt)', desc: 'Submit pesan pengunjung dari halaman /kontak/.' },
  { method: 'POST', path: '/api/v1/auth/login', auth: 'Publik (10/mnt)', desc: 'Login admin (cookie HttpOnly SameSite).' },
  { method: 'POST', path: '/api/v1/auth/refresh', auth: 'Cookie (30/mnt)', desc: 'Perpanjang sesi akses dengan rotasi token.' },
  { method: 'GET', path: '/api/v1/auth/me', auth: 'Admin (30/mnt)', desc: 'Ambil profil & daftar izin admin aktif.' },
  { method: 'POST', path: '/api/v1/auth/logout', auth: 'Admin', desc: 'Hapus cookie & cabut sesi saat ini.' },
  { method: 'GET', path: '/api/v1/admin/dashboard/stats', auth: 'Admin', desc: 'Statistik ringkasan, analitik, dan sync_state.' },
  { method: 'GET', path: '/api/v1/admin/clusters', auth: 'content:read', desc: 'Daftar klaster, unit, galeri, dan status tayang.' },
  { method: 'POST', path: '/api/v1/admin/clusters', auth: 'content:write', desc: 'Tambah klaster baru (PUT/DELETE pakai /{id}).' },
  { method: 'GET', path: '/api/v1/admin/facilities', auth: 'content:read', desc: 'Daftar fasilitas kawasan.' },
  { method: 'GET', path: '/api/v1/admin/articles', auth: 'content:read', desc: 'Daftar berita & artikel berbasis blok.' },
  { method: 'GET', path: '/api/v1/admin/brochures', auth: 'content:read', desc: 'Daftar brosur PDF beserta cover_path.' },
  { method: 'GET', path: '/api/v1/admin/videos', auth: 'content:read', desc: 'Daftar video kawasan beserta poster.' },
  { method: 'GET', path: '/api/v1/admin/faqs', auth: 'content:read', desc: 'Daftar tanya jawab pengunjung.' },
  { method: 'GET', path: '/api/v1/admin/media', auth: 'media:read', desc: 'Daftar aset unggahan (filter kind, status, cursor).' },
  { method: 'POST', path: '/api/v1/admin/media/presign-upload', auth: 'media:write', desc: 'Langkah 1 upload: buat tautan PUT aman.' },
  { method: 'POST', path: '/api/v1/admin/media/{id}/complete', auth: 'media:write', desc: 'Langkah 3 upload: verifikasi isi & aktifkan file.' },
  { method: 'GET', path: '/api/v1/admin/models3d', auth: 'models3d:read', desc: 'Daftar model Tur 3D beserta referensi file.' },
  { method: 'PUT', path: '/api/v1/admin/models3d/{id}/rooms', auth: 'models3d:write', desc: 'Simpan titik kamera tiap ruangan.' },
  { method: 'POST', path: '/api/v1/admin/sync/publish', auth: 'content:write', desc: 'Kirim perubahan ke website & simpan snapshot rollback.' },
  { method: 'GET', path: '/api/v1/admin/sync/snapshots/latest', auth: 'content:read', desc: 'Metadata snapshot terbit terakhir untuk titik kembali.' },
  { method: 'POST', path: '/api/v1/admin/sync/rollback', auth: 'content:write', desc: 'Kembalikan seluruh konten ke snapshot terakhir (wajib confirm: "ROLL-BACK").' },
  { method: 'GET', path: '/api/v1/admin/trash', auth: 'content:read', desc: 'Daftar data terhapus dalam cache undo 7 hari.' },
  { method: 'POST', path: '/api/v1/admin/trash/{id}/restore', auth: 'content:write', desc: 'Pulihkan (Undo) data dari cache sampah 7 hari.' },
  { method: 'DELETE', path: '/api/v1/admin/trash/{id}', auth: 'content:write', desc: 'Hapus permanen satu item dari cache sampah.' },
  { method: 'GET', path: '/api/v1/admin/audit-logs', auth: 'audit:read', desc: 'Riwayat aktivitas keamanan & CRUD admin.' },
];

const WORKFLOW_STEPS = [
  {
    num: '1',
    icon: UploadCloud,
    title: 'Pilih atau upload file langsung',
    desc: 'Di formulir mana pun (klaster, artikel, brosur, video, fasilitas), buka tab Upload Baru di dalam jendela pilih file agar tidak perlu pindah halaman.',
  },
  {
    num: '2',
    icon: History,
    title: 'Otomatis tersimpan (Auto-save)',
    desc: 'Setiap ketikan tersimpan otomatis di browser perangkat ini. Jika tab sempat tertutup, buka kembali menunya lalu tekan Lanjutkan Draf.',
  },
  {
    num: '3',
    icon: Undo2,
    title: 'Cek Pratinjau & Undo / Redo',
    desc: 'Pantau hasil akhir di panel Pratinjau kanan. Di editor artikel tersedia tombol Undo, Redo, serta pintasan bagian mana saja yang berubah.',
  },
  {
    num: '4',
    icon: Rocket,
    title: 'Terbitkan saat sudah siap',
    desc: 'Setelah menyimpan perubahan, jendela konfirmasi otomatis muncul untuk langsung menerbitkan ke website atau memilih Nanti.',
  },
];

const MENU_GUIDE: Array<{ route: RouteKey; title: string; desc: string; icon: typeof Building2 }> = [
  { route: 'overview', title: 'Ringkasan', desc: 'Menampilkan statistik utama, grafik data website, kesiapan publikasi, serta pengingat draf yang bisa ditutup.', icon: CheckCircle2 },
  { route: 'clusters', title: 'Klaster & Rumah', desc: 'Mengatur daftar klaster hunian atau komersial, galeri foto klaster, harga indikatif, denah, dan status terjual.', icon: Building2 },
  { route: 'facilities', title: 'Fasilitas', desc: 'Menambah kategori fasilitas sekitar kawasan (akses tol, sekolah, rumah sakit, olahraga) beserta poinnya.', icon: MapPin },
  { route: 'articles', title: 'Berita & Promo', desc: 'Menulis artikel atau promo per blok paragraf, lengkap dengan pratinjau, Undo/Redo, dan penanda perubahan.', icon: Newspaper },
  { route: 'resources', title: 'Brosur, Video & FAQ', desc: 'Mengelola brosur PDF beserta poster sampul, video kawasan, dan daftar tanya jawab pengunjung.', icon: FileText },
  { route: 'site-content', title: 'Konten Halaman', desc: 'Mengatur destinasi sekitar, landmark, bab serah terima, galeri kawasan, banner halaman, pin peta, dan pengalihan link lama.', icon: Layers },
  { route: 'media', title: 'Foto & File', desc: 'Pusat semua foto, banner, denah, brosur PDF, video, dan file 3D. Bisa dipakai ulang di seluruh menu.', icon: HardDrive },
  { route: 'models3d', title: 'Tur 3D', desc: 'Menghubungkan file 3D rumah, lantai, atau jalan serta mengatur sudut kamera tiap ruangan di tur interaktif.', icon: Box },
  { route: 'inquiries', title: 'Pesan Masuk', desc: 'Menindaklanjuti permintaan survei atau pertanyaan pengunjung website lengkap dengan catatan internal tim.', icon: MessageSquareText },
  { route: 'audit', title: 'Riwayat Aktivitas', desc: 'Catatan lengkap siapa melakukan apa dan kapan, mulai dari login, ubah konten, hapus file, sampai peringatan keamanan.', icon: ShieldCheck },
  { route: 'settings', title: 'Pengaturan', desc: 'Mengubah nomor telepon, email, alamat kantor, jam buka, tautan peta, dan urutan tim marketing.', icon: Settings },
];

const GLOSSARY = [
  { term: 'Nama Tautan / Alamat URL (Slug)', meaning: 'Potongan alamat halaman di browser, misalnya /cluster/gardenville. Dibuat otomatis dari judul supaya rapi dan mudah dibaca.' },
  { term: 'Draf vs Publik', meaning: 'Draf hanya tersimpan di dashboard dan belum terlihat pengunjung. Publik langsung tampil di website utama setelah diterbitkan.' },
  { term: 'Auto-save Draf Lokal', meaning: 'Simpanan cadangan otomatis di browser perangkat ini selama formulir belum disimpan ke server.' },
  { term: 'File 3D Utama vs Versi Ringan', meaning: 'File utama adalah bentuk 3D asli; versi ringan adalah file terkompresi agar tur 3D cepat dimuat di ponsel.' },
  { term: 'Gambar Cahaya & Suasana 3D', meaning: 'Gambar pendukung pencahayaan dan suasana pagi, sore, atau malam pada fitur tur interaktif 3D.' },
  { term: 'Titik Kamera Ruangan', meaning: 'Posisi dan arah pandang kamera ketika pengunjung menekan tombol nama ruangan di dalam tur 3D.' },
  { term: 'Pengalihan Alamat (Redirect)', meaning: 'Mengarahkan pengunjung dari tautan lama ke tautan baru supaya tidak menemui halaman kosong (404).' },
  { term: 'Kode Laporan (Request ID)', meaning: 'Kode unik pada setiap baris di Riwayat Aktivitas. Sertakan kode ini saat melapor kendala kepada developer.' },
  { term: 'Poster / Sampul Brosur', meaning: 'Gambar depan yang tampil sebagai kartu pratinjau brosur di halaman /brosur/ sebelum file PDF dibuka.' },
];

const FORMAT_ORDER: AssetKind[] = [
  'image',
  'hero',
  'floorplan',
  'pdf',
  'video',
  'model3d_mesh',
  'model3d_packed',
  'model3d_texture',
];

const LOG_ENTRIES: Array<{ label: string; tone: 'green' | 'amber' | 'rose' | 'neutral'; meaning: string; action: string }> = [
  { label: 'Berhasil masuk dashboard', tone: 'green', meaning: 'Admin berhasil login menggunakan email dan kata sandi yang sesuai.', action: 'Normal, tidak perlu tindakan.' },
  { label: 'Menambah data baru', tone: 'green', meaning: 'Ada klaster, tipe rumah, berita, fasilitas, brosur, video, atau FAQ baru yang dibuat.', action: 'Periksa tampilannya di website setelah diterbitkan.' },
  { label: 'File selesai diverifikasi', tone: 'green', meaning: 'File lolos pemeriksaan format dan ukuran serta siap dipakai di formulir.', action: 'Normal, langsung bisa dipilih.' },
  { label: 'Menerbitkan perubahan', tone: 'green', meaning: 'Semua pembaruan terbaru sudah dikirim untuk tampil di website utama.', action: 'Cek halaman website terkait beberapa detik kemudian.' },
  { label: 'Pesan baru pengunjung', tone: 'green', meaning: 'Calon pembeli mengirim pertanyaan melalui halaman /kontak/.', action: 'Buka menu Pesan Masuk untuk segera ditindaklanjuti.' },
  { label: 'Mengubah data', tone: 'amber', meaning: 'Admin memperbarui data yang sudah ada seperti harga, teks, foto, urutan kontak, atau status pesan.', action: 'Normal; buka Detail jika ingin memastikan isi perubahan.' },
  { label: 'Menghapus data / file', tone: 'rose', meaning: 'Ada data atau file yang dihapus permanen atau diarsipkan dari sistem.', action: 'Pastikan penghapusan memang disengaja.' },
  { label: 'Gagal masuk', tone: 'rose', meaning: 'Seseorang memasukkan kombinasi email atau kata sandi yang keliru.', action: 'Waspadai bila muncul berulang dalam waktu singkat.' },
  { label: 'Akun dikunci 15 menit', tone: 'rose', meaning: 'Sistem mengunci akses login sementara karena terlalu banyak percobaan gagal.', action: 'Tunggu 15 menit lalu masuk kembali, atau hubungi developer.' },
  { label: 'Peringatan keamanan sesi', tone: 'rose', meaning: 'Terdeteksi sesi login lama dicoba dipakai kembali. Sistem otomatis mencabut sesi tersebut.', action: 'Segera ganti kata sandi admin dan hubungi developer.' },
];

const ERROR_SOLUTIONS = [
  {
    error: 'File Word (.docx) ditolak pada pilihan Brosur PDF',
    cause: 'Kategori Brosur PDF hanya menerima file berformat .pdf, bukan dokumen Word, Excel, atau PowerPoint.',
    fix: 'Buka dokumen di Microsoft Word, Google Docs, atau Canva, lalu pilih Ekspor atau Simpan sebagai PDF (.pdf), kemudian unggah hasil PDF tersebut.',
  },
  {
    error: 'Isi file tidak cocok atau file rusak',
    cause: 'Ekstensi file diganti secara manual (misalnya .jpg diubah jadi .pdf) atau proses unduhan file terpotong.',
    fix: 'Gunakan file asli hasil ekspor dari aplikasi pembuatnya dan pastikan file dapat dibuka normal di perangkat Anda.',
  },
  {
    error: 'Ukuran file terlalu besar (batas maks. 250 MB)',
    cause: 'Ukuran file melebihi batas unggahan maksimal per file.',
    fix: 'Kompres foto ke WebP atau JPG (disarankan di bawah 2 MB) atau kompres video MP4/PDF terlebih dahulu.',
  },
  {
    error: 'Status file "Menunggu verifikasi"',
    cause: 'Koneksi sempat terputus di tengah proses unggah atau saat pemeriksaan otomatis berjalan.',
    fix: 'Buka menu Foto & File, lalu tekan tombol Verifikasi ulang pada baris file tersebut.',
  },
  {
    error: 'Sesi masuk Anda sudah berakhir',
    cause: 'Demi keamanan, sesi login otomatis berakhir setelah cukup lama tidak aktif.',
    fix: 'Masuk kembali dengan email dan kata sandi admin. Draf lokal di perangkat tetap aman.',
  },
  {
    error: 'Terlalu banyak percobaan dalam waktu singkat',
    cause: 'Sistem membatasi laju permintaan untuk mencegah spam dan penyalahgunaan.',
    fix: 'Tunggu sekitar 1 menit lalu ulangi langkah Anda secara normal.',
  },
  {
    error: 'Koneksi ke server terputus',
    cause: 'Jaringan perangkat sedang tidak stabil atau server sedang diperbarui sebentar.',
    fix: 'Periksa koneksi internet Anda, lalu tekan tombol Segarkan beberapa detik kemudian.',
  },
];

const SHORTCUTS = [
  { keys: 'Ctrl + K', desc: 'Cari dan lompat cepat ke menu mana saja' },
  { keys: 'Ctrl + Z', desc: 'Batalkan perubahan terakhir di editor artikel' },
  { keys: 'Ctrl + Y', desc: 'Ulangi perubahan yang dibatalkan (Redo)' },
  { keys: 'Ctrl + Shift + Z', desc: 'Alternatif pintasan Redo' },
  { keys: 'Esc', desc: 'Menutup jendela pop-up yang sedang terbuka' },
];

export function GuidePage({ onNavigate }: { onNavigate: (route: RouteKey) => void }) {
  const { card } = useAdminTheme();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const jumpTo = (id: SectionId) => {
    const el = document.getElementById(`guide-${id}`);
    if (!el) return;
    const scroller = el.closest('main');
    if (scroller) {
      const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 16;
      scroller.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    } else {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const filteredMenu = useMemo(
    () => MENU_GUIDE.filter((m) => !q || m.title.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q)),
    [q],
  );
  const filteredGlossary = useMemo(
    () => GLOSSARY.filter((g) => !q || g.term.toLowerCase().includes(q) || g.meaning.toLowerCase().includes(q)),
    [q],
  );
  const filteredFormats = useMemo(
    () =>
      FORMAT_ORDER.filter((k) => {
        if (!q) return true;
        const m = ASSET_FORMAT_META[k];
        return `${m.label} ${m.acceptedText} ${m.exampleTip}`.toLowerCase().includes(q);
      }),
    [q],
  );
  const filteredLogs = useMemo(
    () => LOG_ENTRIES.filter((l) => !q || `${l.label} ${l.meaning} ${l.action}`.toLowerCase().includes(q)),
    [q],
  );
  const filteredErrors = useMemo(
    () => ERROR_SOLUTIONS.filter((e) => !q || `${e.error} ${e.cause} ${e.fix}`.toLowerCase().includes(q)),
    [q],
  );
  const filteredApi = useMemo(
    () => API_ENDPOINTS.filter((ep) => !q || `${ep.method} ${ep.path} ${ep.auth} ${ep.desc}`.toLowerCase().includes(q)),
    [q],
  );

  const hasNoSearchMatch =
    Boolean(q) &&
    filteredMenu.length === 0 &&
    filteredGlossary.length === 0 &&
    filteredFormats.length === 0 &&
    filteredLogs.length === 0 &&
    filteredErrors.length === 0 &&
    filteredApi.length === 0;

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      <PageHeader
        title="Panduan & Bantuan"
        description="Panduan berbahasa sederhana seputar alur kerja, fungsi menu, format file, arti log aktivitas, solusi error, dan kontak developer."
        countLabel="Lengkap & mudah dibaca"
      />

      {/* Search & Quick Navigation */}
      <section className={`space-y-5 rounded-3xl p-6 shadow-xs sm:p-7 ${card}`}>
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3.5 transition focus-within:border-tki-accent focus-within:bg-white dark:border-white/12 dark:bg-tki-elev-2 dark:focus-within:border-tki-accent-2">
          <Search className="h-5 w-5 shrink-0 text-tki-accent dark:text-tki-bright" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari panduan (misalnya: word, pdf, log, terkunci, 3D, redirect, developer)..."
            className="w-full bg-transparent text-sm text-tki-ink outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="cursor-pointer rounded-full bg-slate-200/70 px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-300/70 dark:bg-white/10 dark:text-slate-200"
            >
              Reset
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2.5">
          {QUICK_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpTo(item.id)}
              className="cursor-pointer rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:border-tki-rule hover:bg-tki-tint hover:text-tki-accent dark:border-white/12 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-tki-bright/50 dark:hover:bg-tki-bright/15 dark:hover:text-tki-bright-soft"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {hasNoSearchMatch && (
        <div className={`rounded-3xl p-12 text-center text-sm text-slate-600 dark:text-slate-300 ${card}`}>
          Tidak ditemukan topik yang cocok untuk &quot;{query}&quot;. Coba kata kunci lain atau hubungi developer di bagian bawah halaman.
        </div>
      )}

      {/* 1. Alur Kerja & Pintasan Keyboard */}
      {!q && (
        <section id="guide-alur" className={`space-y-6 rounded-3xl p-6 shadow-xs sm:p-8 ${card}`}>
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-tki-soft text-tki-accent dark:bg-tki-bright/15 dark:text-tki-bright">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-tki-ink sm:text-xl dark:text-white">
                1. Alur Kerja Harian
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Empat langkah ringkas supaya pekerjaan admin rapi, cepat, dan tidak ada data yang terlewat.
              </p>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {WORKFLOW_STEPS.map((st) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.num}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-6 transition hover:border-tki-rule hover:bg-tki-tint/55 dark:border-white/[0.08] dark:bg-white/[0.025]"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-tki-ink text-xs font-bold text-white dark:bg-white dark:text-tki-ink">
                      {st.num}
                    </span>
                    <Icon className="h-5 w-5 text-tki-accent dark:text-tki-bright" />
                  </div>
                  <h3 className="mt-4 text-[15px] font-bold text-tki-ink dark:text-white">{st.title}</h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">{st.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="space-y-4 rounded-2xl border border-tki-rule/80 bg-tki-tint/70 p-6 dark:border-tki-bright/20 dark:bg-tki-bright/[0.07]">
            <p className="flex items-center gap-2 text-sm font-bold text-tki-ink dark:text-white">
              <Keyboard className="h-4 w-4 text-tki-accent dark:text-tki-bright" />
              Pintasan Keyboard Praktis
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {SHORTCUTS.map((sc) => (
                <div
                  key={sc.keys}
                  className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-white px-4 py-3 text-[13px] dark:border-white/10 dark:bg-tki-elev-2"
                >
                  <kbd className="shrink-0 rounded-lg bg-tki-ink px-2.5 py-1 font-mono text-[11px] font-bold text-white dark:bg-tki-bright dark:text-[#0b0f0d]">
                    {sc.keys}
                  </kbd>
                  <span className="leading-snug text-slate-700 dark:text-slate-200">{sc.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 2. Fungsi Tiap Menu Sidebar */}
      {filteredMenu.length > 0 && (
        <section id="guide-menu" className={`space-y-6 rounded-3xl p-6 shadow-xs sm:p-8 ${card}`}>
          <div className="space-y-1">
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-tki-ink sm:text-xl dark:text-white">
              2. Fungsi Setiap Menu Navigasi
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Pilih kartu mana saja untuk langsung berpindah ke halaman yang dimaksud.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredMenu.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.route}
                  type="button"
                  onClick={() => onNavigate(m.route)}
                  className="group flex cursor-pointer items-start gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-left transition hover:border-tki-rule hover:bg-tki-tint/65 dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-tki-bright/40 dark:hover:bg-white/[0.05]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tki-soft text-tki-accent dark:bg-tki-bright/15 dark:text-tki-bright">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="flex items-center justify-between gap-2 text-sm font-bold text-tki-ink dark:text-white">
                      {m.title}
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-tki-accent dark:group-hover:text-tki-bright" />
                    </p>
                    <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{m.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Glosarium Arti Istilah */}
      {filteredGlossary.length > 0 && (
        <section id="guide-istilah" className={`space-y-6 rounded-3xl p-6 shadow-xs sm:p-8 ${card}`}>
          <div className="space-y-1">
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-tki-ink sm:text-xl dark:text-white">
              3. Arti Istilah Dashboard
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Penjelasan singkat istilah yang sering muncul menggunakan bahasa sehari-hari.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredGlossary.map((g) => (
              <div
                key={g.term}
                className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5 dark:border-white/[0.08] dark:bg-white/[0.025]"
              >
                <h3 className="text-sm font-bold leading-snug text-tki-ink dark:text-white">{g.term}</h3>
                <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{g.meaning}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Format File yang Didukung */}
      {filteredFormats.length > 0 && (
        <section id="guide-format" className={`space-y-6 rounded-3xl p-6 shadow-xs sm:p-8 ${card}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl space-y-1">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-tki-ink sm:text-xl dark:text-white">
                4. Format File &amp; Batas Ukuran
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Pastikan jenis file sesuai kategori. Untuk Brosur PDF, dokumen Word wajib diekspor ke PDF terlebih dahulu.
              </p>
            </div>
            <StatusPill label="Maks. 250 MB / file" tone="green" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filteredFormats.map((kind) => {
              const meta = ASSET_FORMAT_META[kind];
              return (
                <div
                  key={kind}
                  className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/[0.08] dark:bg-white/[0.025]"
                >
                  <p className="text-sm font-bold text-tki-ink dark:text-white">{meta.label}</p>
                  <p className="text-xs font-semibold text-tki-accent dark:text-tki-bright">{meta.acceptedText}</p>
                  <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{meta.exampleTip}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. Arti Pesan Log di Riwayat Aktivitas */}
      {filteredLogs.length > 0 && (
        <section id="guide-log" className={`space-y-6 rounded-3xl p-6 shadow-xs sm:p-8 ${card}`}>
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-tki-ink dark:bg-white/[0.08] dark:text-tki-bright">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-tki-ink sm:text-xl dark:text-white">
                5. Arti Pesan Log Aktivitas
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Biru berarti aktivitas normal, kuning berarti perubahan data, dan merah berarti penghapusan atau peringatan keamanan.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10">
            <table className="w-full text-left text-[13.5px]">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase tracking-wide dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                <tr>
                  <th className="px-5 py-4">Pesan Log</th>
                  <th className="px-5 py-4">Artinya</th>
                  <th className="px-5 py-4">Tindakan Disarankan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {filteredLogs.map((l) => (
                  <tr key={l.label} className="transition hover:bg-tki-tint/55 dark:hover:bg-white/[0.025]">
                    <td className="whitespace-nowrap px-5 py-4 align-top">
                      <StatusPill label={l.label} tone={l.tone} />
                    </td>
                    <td className="px-5 py-4 align-top leading-relaxed text-slate-700 dark:text-slate-200">{l.meaning}</td>
                    <td className="px-5 py-4 align-top leading-relaxed text-slate-600 dark:text-slate-400">{l.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 6. Solusi Pesan Error Umum */}
      {filteredErrors.length > 0 && (
        <section id="guide-error" className={`space-y-6 rounded-3xl p-6 shadow-xs sm:p-8 ${card}`}>
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-tki-ink sm:text-xl dark:text-white">
                6. Solusi Pesan Error Umum
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Langkah cepat jika muncul pesan peringatan atau notifikasi merah saat mengunggah atau menyimpan data.
              </p>
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {filteredErrors.map((e) => (
              <div
                key={e.error}
                className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-6 dark:border-white/10 dark:bg-white/[0.025]"
              >
                <h3 className="text-[15px] font-bold leading-snug text-rose-700 dark:text-rose-300">{e.error}</h3>
                <p className="text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  <strong className="font-semibold text-tki-ink dark:text-white">Penyebab:</strong> {e.cause}
                </p>
                <p className="rounded-xl bg-tki-soft/80 px-4 py-3 text-[13.5px] leading-relaxed text-tki-ink dark:bg-tki-bright/12 dark:text-tki-bright-soft">
                  <strong className="font-semibold text-tki-accent dark:text-tki-bright">Solusi:</strong> {e.fix}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. Documentation API (Developer) */}
      {filteredApi.length > 0 && (
        <section id="guide-api" className={`space-y-6 rounded-3xl p-6 shadow-xs sm:p-8 ${card}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-tki-ink text-tki-bright">
                <Code2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-tki-ink sm:text-xl dark:text-white">
                  7. Documentation API (Developer)
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Referensi teknis terautentikasi khusus developer. Di production, endpoint Swagger publik sengaja dimatikan (<code className="font-mono">404</code>) demi keamanan, jadi seluruh panduan API tersedia di sini.
                </p>
              </div>
            </div>
            {import.meta.env.DEV && (
              <a
                href="/api/docs"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-tki-ink px-4 py-2 text-xs font-semibold text-white hover:bg-tki-ink-hover dark:bg-white dark:text-tki-ink"
              >
                Buka Swagger Lokal
              </a>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-[13px] dark:border-white/[0.08] dark:bg-white/[0.025]">
              <p className="text-xs font-bold text-slate-500 uppercase">Base URL Production</p>
              <code className="mt-1.5 block break-all font-mono text-xs font-semibold text-tki-accent dark:text-tki-bright">
                https://backend-tki-production.up.railway.app
              </code>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-[13px] dark:border-white/[0.08] dark:bg-white/[0.025]">
              <p className="text-xs font-bold text-slate-500 uppercase">Autentikasi</p>
              <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                Cookie <code className="font-mono text-xs">HttpOnly SameSite</code> (<code className="font-mono text-xs">credentials: &apos;include&apos;</code>). Token tidak disimpan di localStorage.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-[13px] dark:border-white/[0.08] dark:bg-white/[0.025]">
              <p className="text-xs font-bold text-slate-500 uppercase">Rate Limit &amp; Upload</p>
              <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                Global 120/mnt · Sesi 30/mnt · Login 10/mnt · Kontak 5/mnt. Upload: <code className="font-mono text-xs">presign → PUT → complete</code> (maks. 250 MB).
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase tracking-wide dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3.5">Method</th>
                  <th className="px-4 py-3.5">Endpoint</th>
                  <th className="px-4 py-3.5">Akses</th>
                  <th className="px-4 py-3.5">Kegunaan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {filteredApi.map((ep) => (
                  <tr key={`${ep.method}-${ep.path}`} className="transition hover:bg-tki-tint/55 dark:hover:bg-white/[0.025]">
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                          ep.method === 'GET'
                            ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300'
                            : ep.method === 'POST'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                              : ep.method === 'PUT'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                        }`}
                      >
                        {ep.method}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-tki-ink dark:text-white">
                      {ep.path}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {ep.auth}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{ep.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 8. Kontak Developer & Bantuan Teknis */}
      <section
        id="guide-kontak"
        className="relative overflow-hidden rounded-3xl border border-slate-900 bg-tki-ink p-7 text-white shadow-sm sm:p-9"
      >
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold text-tki-bright-soft backdrop-blur-xs">
              Dukungan Teknis &amp; Developer
            </span>
            <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white">
              Hubungi Developer · Arief Fajar
            </h2>
            <p className="text-sm leading-relaxed text-slate-200">
              Jika ada kendala di luar panduan ini, lupa kata sandi, peringatan keamanan di log, atau permintaan fitur baru, silakan hubungi langsung.
            </p>
            <p className="text-[13px] leading-relaxed text-tki-on-hero">
              <strong>Agar lebih cepat dibantu:</strong> lampirkan tangkapan layar, waktu kejadian, serta <strong>Kode Laporan</strong> dari menu Riwayat Aktivitas (jika ada).
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <a
              href="https://wa.me/628814554581?text=Halo%20Arief%2C%20saya%20butuh%20bantuan%20Dashboard%20Taman%20Kopo%20Indah."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-bold text-tki-ink shadow-sm transition hover:bg-tki-tint"
            >
              <MessageCircle className="h-4 w-4 text-tki-accent" />
              WA 0881-4554-581
            </a>
            <a
              href="https://instagram.com/arief.fajr"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-bold text-white backdrop-blur-xs transition hover:bg-white/20"
            >
              <Instagram className="h-4 w-4" />
              IG @arief.fajr
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
