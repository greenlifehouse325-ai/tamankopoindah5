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
    desc: 'Di formulir mana pun (klaster, artikel, brosur, video, fasilitas), klik tab Upload Baru di dalam pop-up pilih file agar tidak perlu pindah halaman.',
  },
  {
    num: '2',
    icon: History,
    title: 'Otomatis tersimpan (Auto-save)',
    desc: 'Setiap ketikan tersimpan otomatis di perangkat Anda. Jika browser tertutup, buka kembali menunya lalu klik Lanjutkan Draf.',
  },
  {
    num: '3',
    icon: Undo2,
    title: 'Cek Pratinjau & Undo / Redo',
    desc: 'Lihat tampilan langsung di panel Pratinjau sebelah kanan. Di editor artikel tersedia tombol Undo/Redo dan pintasan bagian yang diubah.',
  },
  {
    num: '4',
    icon: Rocket,
    title: 'Terbitkan dari halaman mana saja',
    desc: 'Tidak perlu kembali ke Ringkasan. Cukup tekan tombol Terbitkan di header atas atau bar bawah, atau pilih Nanti jika belum siap tayang.',
  },
];

const MENU_GUIDE: Array<{ route: RouteKey; title: string; desc: string; icon: typeof Building2 }> = [
  { route: 'overview', title: 'Ringkasan', desc: 'Melihat statistik utama, grafik unit, serta pengingat otomatis bila ada draf atau perubahan belum diterbitkan.', icon: CheckCircle2 },
  { route: 'clusters', title: 'Klaster & Rumah', desc: 'Mengatur daftar klaster hunian/komersial, galeri foto klaster, harga indikatif, denah, dan status terjual/tersedia.', icon: Building2 },
  { route: 'facilities', title: 'Fasilitas', desc: 'Menambah kategori fasilitas sekitar kawasan (akses tol, sekolah, rumah sakit, olahraga, dll.) beserta poinnya.', icon: MapPin },
  { route: 'articles', title: 'Berita & Promo', desc: 'Menulis artikel/promo per blok paragraf & subjudul, lengkap dengan pratinjau, Undo/Redo, dan penanda bagian yang diubah.', icon: Newspaper },
  { route: 'resources', title: 'Brosur, Video & FAQ', desc: 'Mengatur brosur PDF beserta poster/sampul, video kawasan, dan daftar tanya jawab pengunjung.', icon: FileText },
  { route: 'site-content', title: 'Konten Halaman', desc: 'Mengatur destinasi sekitar, landmark, bab serah terima, galeri kawasan, banner halaman, pin peta, dan pengalihan alamat lama.', icon: Layers },
  { route: 'media', title: 'Foto & File', desc: 'Pusat semua foto, banner, denah, brosur PDF, video, dan file 3D. Bisa dipakai ulang di seluruh menu.', icon: HardDrive },
  { route: 'models3d', title: 'Tur 3D', desc: 'Menghubungkan file 3D rumah/lantai/jalan serta mengatur sudut kamera tiap ruangan di tur interaktif.', icon: Box },
  { route: 'inquiries', title: 'Pesan Masuk', desc: 'Menindaklanjuti permintaan survei atau pertanyaan dari pengunjung website beserta catatan internal tim.', icon: MessageSquareText },
  { route: 'audit', title: 'Riwayat Aktivitas', desc: 'Catatan lengkap siapa melakukan apa dan kapan (login, tambah, ubah, hapus, publikasi, hingga peringatan keamanan).', icon: ShieldCheck },
  { route: 'settings', title: 'Pengaturan', desc: 'Mengubah nomor telepon, email, alamat kantor, jam buka, link peta, serta urutan & daftar tim marketing.', icon: Settings },
];

const GLOSSARY = [
  { term: 'Nama Tautan / Alamat URL (sebelumnya Slug)', meaning: 'Potongan alamat halaman di browser, misalnya /cluster/gardenville. Dibuat otomatis dari judul agar rapi dan aman.' },
  { term: 'Draf vs Publik', meaning: 'Draf hanya tersimpan di dashboard dan belum terlihat pengunjung. Publik langsung tayang di website utama.' },
  { term: 'Auto-save Draf Lokal', meaning: 'Simpanan cadangan otomatis di browser perangkat ini selama formulir belum disubmit ke server.' },
  { term: 'File 3D Utama vs Versi Ringan', meaning: 'File utama adalah bentuk 3D asli; versi ringan adalah versi terkompresi agar tur cepat dibuka di ponsel.' },
  { term: 'Gambar Cahaya & Suasana 3D', meaning: 'Gambar pendukung pencahayaan dan nuansa pagi, sore, atau malam pada fitur tur 3D.' },
  { term: 'Titik Kamera Ruangan', meaning: 'Posisi dan arah pandang kamera ketika pengunjung menekan tombol nama ruangan di tur 3D.' },
  { term: 'Pengalihan Alamat (Redirect)', meaning: 'Mengarahkan pengunjung dari link lama ke link baru supaya tidak muncul halaman kosong (404).' },
  { term: 'Kode Laporan (Request ID)', meaning: 'Kode unik pada setiap catatan di Riwayat Aktivitas. Kirim kode ini ke developer saat melapor kendala.' },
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
  { label: 'Berhasil masuk dashboard', tone: 'green', meaning: 'Admin berhasil login menggunakan email dan kata sandi yang benar.', action: 'Normal, tidak perlu tindakan.' },
  { label: 'Menambah / Menulis data baru', tone: 'green', meaning: 'Ada klaster, tipe unit, berita, fasilitas, brosur, video, atau FAQ baru yang dibuat.', action: 'Periksa tampilannya di website jika sudah berstatus Publik.' },
  { label: 'File selesai diunggah & diperiksa', tone: 'green', meaning: 'File asli lolos pemeriksaan format dan ukuran serta siap dipakai di konten.', action: 'Normal, langsung bisa dipilih di formulir.' },
  { label: 'Menerbitkan perubahan ke website', tone: 'green', meaning: 'Semua pembaruan terbaru sudah dikirim untuk tayang di website utama.', action: 'Cek halaman website terkait beberapa detik kemudian.' },
  { label: 'Pesan baru dari pengunjung', tone: 'green', meaning: 'Ada calon pembeli mengisi formulir di halaman /kontak/.', action: 'Buka menu Pesan Masuk dan segera tindak lanjuti.' },
  { label: 'Mengubah data / Memperbarui catatan', tone: 'amber', meaning: 'Admin mengubah informasi yang sudah ada (mis. harga, teks, foto, urutan marketing, atau status pesan).', action: 'Normal; cek Detail jika ingin memastikan isi perubahan.' },
  { label: 'Menghapus data / file', tone: 'rose', meaning: 'Ada data atau file yang dihapus permanen/diarsipkan dari sistem.', action: 'Pastikan penghapusan memang disengaja oleh tim.' },
  { label: 'Gagal masuk (email/sandi salah)', tone: 'rose', meaning: 'Seseorang memasukkan kombinasi email atau kata sandi yang keliru.', action: 'Waspadai jika muncul berkali-kali dalam waktu singkat.' },
  { label: 'Akun dikunci sementara (15 mnt)', tone: 'rose', meaning: 'Sistem otomatis mengunci akses login sementara karena terlalu banyak percobaan gagal.', action: 'Tunggu 15 menit lalu coba dengan kata sandi yang benar, atau hubungi developer.' },
  { label: 'Peringatan keamanan sesi lama dipakai ulang', tone: 'rose', meaning: 'Terdeteksi sesi login lama dicoba dipakai kembali. Sistem otomatis mencabut sesi tersebut.', action: 'Segera ganti kata sandi admin dan hubungi developer.' },
];

const ERROR_SOLUTIONS = [
  {
    error: 'File Word (.docx) tidak bisa diunggah ke pilihan Brosur PDF',
    cause: 'Kategori Brosur PDF hanya menerima file berformat .pdf, bukan dokumen Word, Excel, atau PowerPoint.',
    fix: 'Buka dokumen di Microsoft Word / Google Docs / Canva, lalu pilih Ekspor atau Simpan sebagai PDF (.pdf), kemudian unggah hasil PDF tersebut.',
  },
  {
    error: 'Isi file tidak cocok atau file rusak',
    cause: 'File merupakan hasil ganti nama ekstensi secara manual (misalnya .jpg diganti jadi .pdf) atau file terpotong saat diunduh.',
    fix: 'Gunakan file asli hasil ekspor dari aplikasi pembuatnya dan pastikan file dapat dibuka normal di perangkat Anda.',
  },
  {
    error: 'Ukuran file terlalu besar (batas maks. 250 MB)',
    cause: 'Ukuran file melebihi batas unggahan maksimal per file.',
    fix: 'Kompres gambar ke WebP/JPG (disarankan di bawah 2 MB) atau kompres video MP4/PDF sebelum mengunggah ulang.',
  },
  {
    error: 'Status file "Menunggu verifikasi"',
    cause: 'Koneksi sempat terputus di tengah proses unggah atau saat pemeriksaan otomatis.',
    fix: 'Buka menu Foto & File lalu tekan tombol Verifikasi ulang pada baris file tersebut.',
  },
  {
    error: 'Sesi masuk Anda sudah berakhir',
    cause: 'Demi keamanan, sesi login otomatis berakhir jika lama tidak digunakan.',
    fix: 'Cukup login kembali. Draf ketikan lokal Anda tetap aman dan bisa dilanjutkan setelah masuk.',
  },
  {
    error: 'Terlalu banyak percobaan dalam waktu singkat',
    cause: 'Sistem membatasi frekuensi permintaan untuk mencegah spam atau serangan bot.',
    fix: 'Tunggu sekitar 1 menit lalu ulangi tindakan Anda dengan normal.',
  },
  {
    error: 'Koneksi ke server terputus',
    cause: 'Internet perangkat sedang tidak stabil atau server sedang memperbarui diri sebentar.',
    fix: 'Periksa jaringan Wi-Fi/seluler Anda lalu tekan tombol Segarkan atau coba kembali beberapa detik lagi.',
  },
];

const SHORTCUTS = [
  { keys: 'Ctrl + K', desc: 'Cari dan lompat cepat ke menu mana saja' },
  { keys: 'Ctrl + Z', desc: 'Batalkan perubahan terakhir di editor artikel (di luar kotak ketik)' },
  { keys: 'Ctrl + Y', desc: 'Ulangi perubahan yang dibatalkan (Redo)' },
  { keys: 'Ctrl + Shift + Z', desc: 'Alternatif tombol Redo' },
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
    <div className="space-y-5">
      <PageHeader
        title="Panduan & Bantuan Admin"
        description="Buku panduan lengkap berbahasa sederhana: alur kerja, arti istilah, format file, arti log aktivitas, solusi error, hingga kontak developer."
        countLabel="Lengkap & selalu siap dibaca"
      />

      {/* Search + Quick Jump */}
      <section className={`space-y-3 rounded-2xl p-4 sm:p-5 ${card}`}>
        <div className="flex items-center gap-2.5 rounded-xl border border-black/10 bg-[#f1efe9] px-4 py-2.5 dark:border-white/12 dark:bg-[#1c1f24]">
          <Search className="h-4 w-4 shrink-0 text-[#5b646f]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari bantuan (mis. word, pdf, log, terkunci, 3D, redirect, developer)..."
            className="w-full bg-transparent text-xs outline-none sm:text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-[#5b646f] hover:bg-black/5 dark:hover:bg-white/10"
            >
              Reset
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpTo(item.id)}
              className="cursor-pointer rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-[11px] font-semibold text-[#1d242c] transition hover:border-[#1b7f52]/40 hover:bg-[#e6f4ed] dark:border-white/10 dark:bg-white/[0.06] dark:text-zinc-200 dark:hover:bg-white/12"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {hasNoSearchMatch && (
        <div className={`rounded-2xl p-10 text-center text-xs text-[#5b646f] ${card}`}>
          Tidak ditemukan topik yang cocok untuk &quot;{query}&quot;. Coba kata kunci lain atau hubungi developer di bagian bawah halaman ini.
        </div>
      )}

      {/* 1. Alur Kerja & Pintasan Keyboard */}
      {!q && (
        <section id="guide-alur" className={`space-y-4 rounded-2xl p-5 sm:p-6 ${card}`}>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e6f4ed] text-[#1b7f52] dark:bg-[#34d399]/15 dark:text-[#34d399]">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-bold sm:text-lg">
                1. Alur Kerja Harian (Anti-Lupa)
              </h2>
              <p className="text-xs text-[#5b646f] dark:text-zinc-400">
                Empat langkah ringkas agar mengelola website cepat dan tidak ada pekerjaan yang hilang.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {WORKFLOW_STEPS.map((st) => {
              const Icon = st.icon;
              return (
                <div
                  key={st.num}
                  className="rounded-xl border border-black/[0.06] bg-[#fafbfc] p-4 dark:border-white/[0.08] dark:bg-white/[0.03]"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1d242c] text-[11px] font-bold text-white dark:bg-[#eceae4] dark:text-[#1d242c]">
                      {st.num}
                    </span>
                    <Icon className="h-4 w-4 text-[#1b7f52] dark:text-[#34d399]" />
                  </div>
                  <h3 className="mt-3 text-xs font-bold">{st.title}</h3>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-[#5b646f] dark:text-zinc-400">{st.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-black/[0.06] bg-[#f1efe9]/70 p-4 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <p className="mb-2.5 flex items-center gap-1.5 text-xs font-bold">
              <Keyboard className="h-4 w-4 text-[#1b7f52] dark:text-[#34d399]" />
              Pintasan Keyboard Praktis
            </p>
            <div className="flex flex-wrap gap-2">
              {SHORTCUTS.map((sc) => (
                <div key={sc.keys} className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-[11px] shadow-2xs dark:bg-[#1c1f24]">
                  <kbd className="rounded bg-[#1d242c] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-[#eceae4] dark:text-[#1d242c]">
                    {sc.keys}
                  </kbd>
                  <span className="text-[#5b646f] dark:text-zinc-300">{sc.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 2. Fungsi Tiap Menu Sidebar */}
      {filteredMenu.length > 0 && (
        <section id="guide-menu" className={`space-y-4 rounded-2xl p-5 sm:p-6 ${card}`}>
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold sm:text-lg">
              2. Fungsi Setiap Menu di Sidebar
            </h2>
            <p className="text-xs text-[#5b646f] dark:text-zinc-400">
              Klik salah satu kartu di bawah untuk langsung menuju halamannya.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredMenu.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.route}
                  type="button"
                  onClick={() => onNavigate(m.route)}
                  className="group flex cursor-pointer items-start gap-3 rounded-xl border border-black/[0.06] bg-[#fafbfc] p-3.5 text-left transition hover:border-[#1b7f52]/40 hover:bg-[#e6f4ed]/50 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#edeae2] text-[#1d242c] dark:bg-white/[0.08] dark:text-[#eceae4]">
                    <Icon className="h-4 w-4 text-[#1b7f52] dark:text-[#34d399]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center justify-between gap-2 text-xs font-bold">
                      {m.title}
                      <ArrowRight className="h-3.5 w-3.5 opacity-40 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#5b646f] dark:text-zinc-400">{m.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Glosarium Arti Istilah */}
      {filteredGlossary.length > 0 && (
        <section id="guide-istilah" className={`space-y-4 rounded-2xl p-5 sm:p-6 ${card}`}>
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold sm:text-lg">
              3. Arti Istilah di Dashboard (Bahasa Awam)
            </h2>
            <p className="text-xs text-[#5b646f] dark:text-zinc-400">
              Penjelasan singkat istilah yang sering muncul supaya semua admin langsung paham.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredGlossary.map((g) => (
              <div
                key={g.term}
                className="rounded-xl border border-black/[0.06] bg-[#fafbfc] p-4 dark:border-white/[0.08] dark:bg-white/[0.03]"
              >
                <h3 className="text-xs font-bold text-[#1d242c] dark:text-white">{g.term}</h3>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#5b646f] dark:text-zinc-400">{g.meaning}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Format File yang Didukung */}
      {filteredFormats.length > 0 && (
        <section id="guide-format" className={`space-y-4 rounded-2xl p-5 sm:p-6 ${card}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-bold sm:text-lg">
                4. Format File yang Didukung &amp; Batas Ukuran
              </h2>
              <p className="text-xs text-[#5b646f] dark:text-zinc-400">
                Pastikan jenis file cocok dengan kategori yang dipilih. Khusus Brosur PDF, dokumen Word wajib diekspor ke PDF terlebih dahulu.
              </p>
            </div>
            <StatusPill label="Maks. 250 MB / file" tone="green" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {filteredFormats.map((kind) => {
              const meta = ASSET_FORMAT_META[kind];
              return (
                <div
                  key={kind}
                  className="rounded-xl border border-black/[0.06] bg-[#fafbfc] p-3.5 dark:border-white/[0.08] dark:bg-white/[0.03]"
                >
                  <p className="text-xs font-bold">{meta.label}</p>
                  <p className="mt-1 text-[11px] font-semibold text-[#16603f] dark:text-[#34d399]">{meta.acceptedText}</p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#5b646f] dark:text-zinc-400">{meta.exampleTip}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. Arti Pesan Log di Riwayat Aktivitas */}
      {filteredLogs.length > 0 && (
        <section id="guide-log" className={`space-y-4 rounded-2xl p-5 sm:p-6 ${card}`}>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edeae2] text-[#1d242c] dark:bg-white/[0.08] dark:text-[#eceae4]">
              <ShieldAlert className="h-4 w-4 text-[#c4713b] dark:text-[#e39a62]" />
            </div>
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-bold sm:text-lg">
                5. Arti Pesan di Riwayat Aktivitas (Log)
              </h2>
              <p className="text-xs text-[#5b646f] dark:text-zinc-400">
                Setiap warna label menunjukkan tingkat perhatian: Hijau normal, Kuning perubahan data, Merah hapus atau peringatan keamanan.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-black/[0.07] dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f1efe9] text-[11px] text-[#5b646f] dark:bg-white/[0.05] dark:text-zinc-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Pesan Log</th>
                  <th className="px-4 py-3 font-semibold">Artinya</th>
                  <th className="px-4 py-3 font-semibold">Yang Perlu Dilakukan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {filteredLogs.map((l) => (
                  <tr key={l.label} className="hover:bg-[#fafbfc] dark:hover:bg-white/[0.02]">
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusPill label={l.label} tone={l.tone} />
                    </td>
                    <td className="px-4 py-3 text-[11.5px] leading-relaxed text-[#334155] dark:text-zinc-300">{l.meaning}</td>
                    <td className="px-4 py-3 text-[11.5px] leading-relaxed text-[#5b646f] dark:text-zinc-400">{l.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 6. Solusi Pesan Error Umum */}
      {filteredErrors.length > 0 && (
        <section id="guide-error" className={`space-y-4 rounded-2xl p-5 sm:p-6 ${card}`}>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#faefe6] text-[#9a5226] dark:bg-[#e39a62]/15 dark:text-[#f1b687]">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-base font-bold sm:text-lg">
                6. Arti Pesan Error Umum &amp; Cara Mengatasinya
              </h2>
              <p className="text-xs text-[#5b646f] dark:text-zinc-400">
                Panduan cepat apabila muncul notifikasi merah saat mengunggah file atau menyimpan perubahan.
              </p>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {filteredErrors.map((e) => (
              <div
                key={e.error}
                className="rounded-xl border border-[#c4713b]/20 bg-[#faefe6]/55 p-4 dark:border-[#e39a62]/25 dark:bg-[#e39a62]/10"
              >
                <h3 className="text-xs font-bold text-[#7c3f18] dark:text-[#f6c49d]">{e.error}</h3>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#4f3a29] dark:text-zinc-200">
                  <strong>Penyebab:</strong> {e.cause}
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#144c33] dark:text-[#9eeac5]">
                  <strong>Solusi:</strong> {e.fix}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. Kontak Developer & Bantuan Teknis */}
      <section
        id="guide-kontak"
        className="rounded-2xl border border-[#1b7f52]/25 bg-gradient-to-br from-[#e6f4ed] to-[#f9f8f4] p-6 dark:border-[#34d399]/25 dark:from-[#12261e] dark:to-[#181b20]"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#16603f] shadow-2xs dark:bg-[#34d399]/15 dark:text-[#34d399]">
              Dukungan Teknis &amp; Developer
            </span>
            <h2 className="mt-3 font-[family-name:var(--font-display)] text-xl font-bold text-[#143d2b] dark:text-white">
              Hubungi Developer · Arief Fajar
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#25523d] dark:text-zinc-300">
              Jika terjadi kendala yang tidak tercantum di panduan ini, lupa kata sandi, peringatan keamanan di log, atau ingin menambah fitur baru, silakan hubungi langsung.
            </p>
            <p className="mt-2 text-[11px] text-[#25523d]/85 dark:text-zinc-400">
              <strong>Agar cepat ditangani, sertakan:</strong> screenshot layar, waktu kejadian, serta <strong>Kode Laporan</strong> dari menu <em>Riwayat Aktivitas</em> (bila ada).
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <a
              href="https://wa.me/628814554581?text=Halo%20Arief%2C%20saya%20butuh%20bantuan%20Dashboard%20Taman%20Kopo%20Indah."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1b7f52] px-5 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#166843] dark:bg-[#34d399] dark:text-[#111316]"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp: 0881-4554-581
            </a>
            <a
              href="https://instagram.com/arief.fajr"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#c4713b] px-5 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#a85f30]"
            >
              <Instagram className="h-4 w-4" />
              Instagram: @arief.fajr
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
