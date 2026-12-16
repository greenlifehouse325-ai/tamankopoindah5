# Frontend Taman Kopo Indah

Website menggunakan Astro dengan React islands untuk navigasi, galeri bergerak,
dan formulir kontak pada halaman terkait.
Seluruh isi Beranda tetap tersedia, termasuk galeri, Tidewell, informasi komersial,
pengelolaan, berita, dan kontak. Galeri memakai enam gambar asli dari aset TKI.

## Halaman utama

- Hunian memuat 14 tipe rumah, filter klaster dan lantai, denah, album foto lingkungan, tur interior, serta video Sommerville.
- Komersial membandingkan Pinewood S.O.H.O dengan Tradepoint. Pengunjung dapat memperbesar denah, memeriksa peta blok, dan menonton serah terima.
- Pengelolaan menyediakan layanan warga, tur ruang bersama, fasilitas, kegiatan warga, peta kawasan dan jam kantor.
- Berita memuat sorotan warga, panduan, video rumah contoh, filter kategori, pencarian judul, dan 12 rute artikel di `/berita/[slug]/`.
- Kontak menampilkan formulir dan Google Maps dengan pilihan peta jalan atau satelit. Tombol arah menuju pin kantor pada tautan resmi TKI.
- Halaman 404 memiliki navigasi pulang, tautan ke Hunian dan ilustrasi pintu.

Keempat halaman kategori punya delapan bagian termasuk hero. Komponen Astro mengadaptasi Field Notes, Blendy, Archive, Orvante, Freight, Recognition, Project Index, dan DocuMind dari proyek Portofolio. Gambar memakai WebP lokal. Galeri mendukung panah keyboard dan gestur sentuh. Peta dimuat ketika mendekati layar. Video dimuat saat dipilih. Daftar tiga film juga tersedia lewat tombol Tonton video di Beranda.

Dari root proyek:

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
melayang melalui transisi 650ms. Ukuran dan posisi logo, menu, serta tombol sama
sebelum/sesudah scroll; hanya bidang latar yang berubah inset, warna, dan radius.
Panel menu ponsel turun dari atas saat dibuka, dan naik saat ditutup.
Kartu berita Beranda mengarah ke halaman artikel lokal.
Lenis menghaluskan wheel dan tautan bagian halaman, dengan sentuhan native dan
dukungan reduced motion. Menu menahan scroll latar sampai ditutup.
Hero menggunakan satu tinggi viewport, termasuk navbar. Halaman dengan hero memakai
visualisasi baru dari referensi aslinya: Gardenville, Blossomville, Pinewood
S.O.H.O, taman kawasan, kegiatan Cap Go Meh, dan gerbang Gardenville.
Langit biru berawan dan ruang teks disamakan. Pemetaan dan titik fokus ponsel
berada di `src/data/heroes.ts`; gambar master, referensi, dan prompt lengkap
berada di arsip lokal `../assets/generated/heroes/`. Repositori memuat manifest dan gambar WebP siap pakai.
Label kecil kategori pada hero dihilangkan; judul dan deskripsi tiap halaman
dibedakan. Footer bersama menyediakan jadwal kunjungan, navigasi, alamat kantor,
jam layanan, telepon, email, dan Instagram.
Di desktop, deretan rumah ditampilkan utuh di bawah teks hitam. Di ponsel portrait,
foto diperbesar dan dinaikkan; sisi foto boleh terpotong agar rumah terlihat lebih dekat.
Jalankan `node scripts/prepare-hero-media.mjs` dari root untuk membuat WebP hero.
Reveal baru disiapkan setelah scroll pertama. Petunjuk geser dan tombol jeda
galeri dihapus; galeri tetap dapat digeser dan berhenti saat hover atau fokus.
Lengkungan galeri ponsel dibuat lebih landai (22–30px) agar jarak tidak berlebihan.

## Halaman kontak

`src/components/ContactForm.tsx` dan `src/styles/contact.css` mengadaptasi pola dari
`D:/Portofolio/src/components/portfolio/ContactForm.tsx` dan stylesheet pasangannya.
Judul memakai aksen Instrument Serif. Formulir menyediakan nama, email, pesan,
pilihan keperluan dan cluster, lalu pratinjau sebelum membuka WhatsApp/email.
Tautan kartu rumah mengisi cluster dan tipe pada formulir melalui query URL.
Tidak ada pengiriman otomatis atau penyimpanan pesan melalui API pada alur ini.
Tombol salin memakai Clipboard API dengan fallback manual. Animasi menghormati
preferensi reduced motion; formulir menjadi satu kolom di layar kecil.
