import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Box,
  Building2,
  CheckCircle2,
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

type SectionId = 'alur' | 'menu' | 'istilah' | 'format' | 'log' | 'error' | 'kontak';

const QUICK_NAV: Array<{ id: SectionId; label: string }> = [
  { id: 'alur', label: 'Alur Kerja' },
  { id: 'menu', label: 'Fungsi Menu' },
  { id: 'istilah', label: 'Arti Istilah' },
  { id: 'format', label: 'Format File' },
  { id: 'log', label: 'Arti Log' },
  { id: 'error', label: 'Solusi Error' },
  { id: 'kontak', label: 'Kontak Developer' },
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
    document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  const hasNoSearchMatch =
    Boolean(q) &&
    filteredMenu.length === 0 &&
    filteredGlossary.length === 0 &&
    filteredFormats.length === 0 &&
    filteredLogs.length === 0 &&
    filteredErrors.length === 0;

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-12">
      <PageHeader
        title="Panduan & Bantuan"
        description="Panduan berbahasa sederhana seputar alur kerja, fungsi menu, format file, arti log aktivitas, solusi error, dan kontak developer."
        countLabel="Lengkap & mudah dibaca"
      />

      {/* Search & Quick Navigation */}
      <section className={`space-y-5 rounded-3xl p-6 shadow-xs sm:p-7 ${card}`}>
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3.5 transition focus-within:border-blue-500 focus-within:bg-white dark:border-white/12 dark:bg-[#161c26] dark:focus-within:border-sky-400">
          <Search className="h-5 w-5 shrink-0 text-blue-600 dark:text-sky-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari panduan (misalnya: word, pdf, log, terkunci, 3D, redirect, developer)..."
            className="w-full bg-transparent text-sm text-[#0f172a] outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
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
              className="cursor-pointer rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-white/12 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-sky-400/50 dark:hover:bg-sky-500/15 dark:hover:text-sky-200"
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
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-sky-500/15 dark:text-sky-400">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[#0f172a] sm:text-xl dark:text-white">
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
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-6 transition hover:border-blue-200 hover:bg-blue-50/30 dark:border-white/[0.08] dark:bg-white/[0.025]"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0f172a] text-xs font-bold text-white dark:bg-white dark:text-[#0f172a]">
                      {st.num}
                    </span>
                    <Icon className="h-5 w-5 text-blue-600 dark:text-sky-400" />
                  </div>
                  <h3 className="mt-4 text-[15px] font-bold text-[#0f172a] dark:text-white">{st.title}</h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">{st.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="space-y-4 rounded-2xl border border-sky-200/70 bg-sky-50/60 p-6 dark:border-sky-400/20 dark:bg-sky-500/[0.07]">
            <p className="flex items-center gap-2 text-sm font-bold text-[#0f172a] dark:text-white">
              <Keyboard className="h-4 w-4 text-blue-600 dark:text-sky-400" />
              Pintasan Keyboard Praktis
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {SHORTCUTS.map((sc) => (
                <div
                  key={sc.keys}
                  className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-white px-4 py-3 text-[13px] dark:border-white/10 dark:bg-[#161c26]"
                >
                  <kbd className="shrink-0 rounded-lg bg-[#0f172a] px-2.5 py-1 font-mono text-[11px] font-bold text-white dark:bg-sky-400 dark:text-[#090d12]">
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
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[#0f172a] sm:text-xl dark:text-white">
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
                  className="group flex cursor-pointer items-start gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-left transition hover:border-blue-300 hover:bg-blue-50/40 dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-sky-400/40 dark:hover:bg-white/[0.05]"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-sky-500/15 dark:text-sky-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="flex items-center justify-between gap-2 text-sm font-bold text-[#0f172a] dark:text-white">
                      {m.title}
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600 dark:group-hover:text-sky-400" />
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
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[#0f172a] sm:text-xl dark:text-white">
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
                <h3 className="text-sm font-bold leading-snug text-[#0f172a] dark:text-white">{g.term}</h3>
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
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[#0f172a] sm:text-xl dark:text-white">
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
                  <p className="text-sm font-bold text-[#0f172a] dark:text-white">{meta.label}</p>
                  <p className="text-xs font-semibold text-blue-700 dark:text-sky-300">{meta.acceptedText}</p>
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
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-[#0f172a] dark:bg-white/[0.08] dark:text-sky-300">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[#0f172a] sm:text-xl dark:text-white">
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
                  <tr key={l.label} className="transition hover:bg-blue-50/30 dark:hover:bg-white/[0.025]">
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
              <h2 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[#0f172a] sm:text-xl dark:text-white">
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
                  <strong className="font-semibold text-[#0f172a] dark:text-white">Penyebab:</strong> {e.cause}
                </p>
                <p className="rounded-xl bg-blue-50/75 px-4 py-3 text-[13.5px] leading-relaxed text-blue-950 dark:bg-sky-500/12 dark:text-sky-100">
                  <strong className="font-semibold text-blue-700 dark:text-sky-300">Solusi:</strong> {e.fix}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. Kontak Developer & Bantuan Teknis */}
      <section
        id="guide-kontak"
        className="relative overflow-hidden rounded-3xl border border-slate-900 bg-[#0f172a] p-7 text-white shadow-sm sm:p-9"
      >
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold text-sky-200 backdrop-blur-xs">
              Dukungan Teknis &amp; Developer
            </span>
            <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-white">
              Hubungi Developer · Arief Fajar
            </h2>
            <p className="text-sm leading-relaxed text-slate-200">
              Jika ada kendala di luar panduan ini, lupa kata sandi, peringatan keamanan di log, atau permintaan fitur baru, silakan hubungi langsung.
            </p>
            <p className="text-[13px] leading-relaxed text-sky-100/90">
              <strong>Agar lebih cepat dibantu:</strong> lampirkan tangkapan layar, waktu kejadian, serta <strong>Kode Laporan</strong> dari menu Riwayat Aktivitas (jika ada).
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <a
              href="https://wa.me/628814554581?text=Halo%20Arief%2C%20saya%20butuh%20bantuan%20Dashboard%20Taman%20Kopo%20Indah."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-bold text-[#0f172a] shadow-sm transition hover:bg-sky-50"
            >
              <MessageCircle className="h-4 w-4 text-blue-600" />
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
