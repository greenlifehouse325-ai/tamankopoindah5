# Frontend Taman Kopo Indah

Website menggunakan Astro dengan React untuk galeri desktop dan formulir Kontak. Kedua komponen dimuat saat mendekati layar.
Seluruh isi Beranda tetap tersedia, termasuk galeri, Tidewell, informasi komersial,
pengelolaan, berita, dan kontak. Galeri memakai enam gambar asli dari aset TKI.

## Halaman utama

- Hunian memuat 14 tipe rumah, filter klaster dan lantai, denah, album foto lingkungan, tur interior, serta video Sommerville.
- Komersial membandingkan Pinewood S.O.H.O dengan Tradepoint. Pengunjung dapat memperbesar denah, memeriksa peta blok, dan menonton serah terima.
- Pengelolaan menyediakan layanan warga, tur ruang bersama, fasilitas, kegiatan warga, peta kawasan dan jam kantor.
- Berita memuat sorotan warga, panduan, video rumah contoh, filter kategori, pencarian judul, dan 12 rute artikel di `/berita/[slug]/`.
- Kontak menampilkan formulir dan Google Maps dengan pilihan peta jalan atau satelit. Tombol arah menuju pin kantor pada tautan resmi TKI.
- Halaman 404 memiliki navigasi pulang, tautan ke Hunian dan ilustrasi pintu.

Beranda dan empat kategori masing-masing punya sembilan bagian termasuk hero. Kontak punya empat bagian, termasuk panduan kunjungan. Komponen Astro mengadaptasi Field Notes, Blendy, Archive, Freight, Recognition, Project Index, dan DocuMind dari proyek Portofolio. Gambar memakai WebP lokal. Galeri mendukung panah keyboard dan gestur sentuh. Peta dimuat ketika mendekati layar. Video dimuat saat dipilih. Daftar empat film juga tersedia lewat tombol Tonton video di Beranda.

## Halaman rincian

- Kartu properti menuju sembilan halaman di `/cluster/[slug]/`. Tautan tiap tipe membuka bagian yang sesuai melalui `#tipe-[slug]`.
- Kartu fasilitas menuju enam halaman di `/pengelolaan/[slug]/`. Setiap halaman menyediakan foto dan pilihan tujuan di Google Maps.
- Foto dan denah dapat diperbesar. Lihat [laporan penggunaan aset](../docs/ASET.md) untuk memeriksa pemetaan sumber ke halaman.
- Footer memuat tiga tautan WhatsApp dengan nama klaster otomatis pada halaman properti.

## Perintah dari akar proyek

```powershell
npm exec --workspace frontend -- astro dev --background
npm run check --workspace frontend
npm run build --workspace frontend
```

Jika menjalankan server langsung dari folder frontend, gunakan:

```powershell
npx astro dev --background
```

## Animasi bawah halaman

Reveal pada judul, galeri, paragraf, dan CTA memakai IntersectionObserver.
Bagian tambahan Tidewell mengadaptasi gerakan spread/stack/arc/zoom dari
`D:/Portofolio/src/components/lab/Tidewell.astro` menggunakan foto TKI.
Gerakan mengikuti scroll native, berhenti bekerja saat di luar layar, dan
berubah menjadi galeri statis bila pengguna memilih reduced motion.

## Bahasa, navigasi, dan scroll

Konten memakai bahasa Indonesia dan font Manrope yang disimpan bersama aplikasi.
Navbar mengikuti urutan Beranda, Hunian, Komersial, Pengelolaan, Berita, Kontak.
Navbar dan footer menghubungkan keenam halaman. Penanda menu aktif mengikuti rute.
Navbar transparan saat berada di atas, lalu latarnya menyatu menjadi bidang
melayang melalui transisi opasitas dan transformasi. Posisi logo, menu, dan tombol tetap.
Panel menu ponsel turun dari atas saat dibuka, dan naik saat ditutup.
Kartu berita Beranda mengarah ke halaman artikel lokal.
Lenis hanya dimuat untuk mouse atau trackpad jika animasi diizinkan. Ponsel memakai pengguliran bawaan dan galeri geser. Menu menahan scroll latar sampai ditutup.
Hero menggunakan satu tinggi viewport, termasuk navbar. Halaman dengan hero memakai
visualisasi baru dari referensi aslinya: Gardenville, Blossomville, Pinewood
S.O.H.O, taman kawasan, kegiatan Cap Go Meh, dan gerbang Gardenville.
Langit biru berawan dan ruang teks disamakan. Titik fokus untuk potongan WebP ponsel 1024 × 960 ditentukan di `scripts/prepare-hero-media.mjs`. Gambar master, referensi, dan prompt lengkap
berada di arsip lokal `../assets/generated/heroes/`. Repositori memuat manifest dan gambar WebP siap pakai.
Label kecil kategori pada hero dihilangkan; judul dan deskripsi tiap halaman
dibedakan. Footer bersama menyediakan jadwal kunjungan, navigasi, alamat kantor,
jam layanan, telepon, email, dan Instagram.
Di desktop, deretan rumah ditampilkan utuh di bawah teks hitam. Di ponsel portrait,
foto diperbesar dan dinaikkan; sisi foto boleh terpotong agar rumah terlihat lebih dekat.
Jalankan `node scripts/prepare-hero-media.mjs` dari root untuk membuat WebP hero.
Gunakan `node scripts/prepare-mobile-media.mjs` dengan arsip gambar asli untuk menyiapkan
logo dan ukuran 64, 144, 240, serta 768 piksel sesuai kebutuhan. Simpan berkas hasil
bersama `src/data/mobile-sizes.json` agar build Vercel tetap mandiri.

Gambar utama memakai prioritas tinggi. Galeri dan kartu memakai ukuran responsif
dan dimuat saat kelompoknya berjarak 650 piksel dari layar. Saat JavaScript
dinonaktifkan, browser memilih sumber gambar langsung dari `srcset`.
Reveal baru disiapkan setelah scroll pertama. Petunjuk geser dan tombol jeda
galeri dihapus; galeri tetap dapat digeser dan berhenti saat hover atau fokus.
Lengkungan galeri ponsel dibuat lebih landai (22–30px) agar jarak tidak berlebihan.

## Halaman kontak

`src/components/ContactForm.tsx` dan `src/styles/contact.css` mengadaptasi pola dari
`D:/Portofolio/src/components/portfolio/ContactForm.tsx` dan stylesheet pasangannya.
Judul memakai aksen Instrument Serif. Formulir menyediakan nama, email, pesan,
pilihan keperluan dan cluster, lalu pratinjau sebelum membuka WhatsApp/email.
Tautan formulir yang menyertakan parameter cluster dan tipe tetap dapat mengisi pesan.
Tidak ada pengiriman otomatis atau penyimpanan pesan melalui API pada alur ini.
Tombol salin memakai Clipboard API dengan fallback manual. Animasi menghormati
preferensi reduced motion. Formulir menjadi satu kolom di layar kecil.
