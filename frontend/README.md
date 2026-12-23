# Frontend Taman Kopo Indah V

Astro membangun halaman statis dari katalog bersama. Beranda menampilkan pencarian properti, album udara dengan lima video kawasan, pilihan properti, galeri pertemuan dengan video serah terima dan berita.

## Properti

Gardenville, Grand Sommerville dan S.O.H.O. Pinewood memiliki halaman detail di /cluster/[slug]/. Filter dan pembanding rumah membaca data yang sama dengan halaman detail. Peta Gardenville edisi Desember 2026 menjadi acuan variasi luas Calista. Enam alamat klaster terdahulu dialihkan ke daftar properti terkait oleh Vercel.

## Media

Jalankan dari akar proyek setelah npm ci. Folder sumber harus memiliki susunan seperti scripts/photos.json. FFmpeg diperlukan untuk video. Aset publik yang sudah dioptimalkan disertakan dalam Git.

~~~powershell
node scripts/prepare-photos.mjs D:\Asset_web
node scripts/prepare-videos.mjs D:\Asset_web
~~~

## Halaman kontak

`src/components/ContactForm.tsx` dan `src/styles/contact.css` mengadaptasi pola dari
`D:/Portofolio/src/components/portfolio/ContactForm.tsx` dan stylesheet pasangannya.
Judul memakai aksen Instrument Serif. Formulir menyediakan nama, email, pesan,
pilihan keperluan dan cluster, lalu pratinjau sebelum membuka WhatsApp/email.
Tautan formulir yang menyertakan parameter cluster dan tipe tetap dapat mengisi pesan.
Tidak ada pengiriman otomatis atau penyimpanan pesan melalui API pada alur ini.
Tombol salin memakai Clipboard API dengan fallback manual. Animasi menghormati
preferensi reduced motion. Formulir menjadi satu kolom di layar kecil.
