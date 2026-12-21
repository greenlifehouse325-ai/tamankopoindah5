# Video dari situs sumber

Pemeriksaan terhadap 40 halaman publik menemukan 5 file MP4 dan 7 ID video
YouTube unik. Semua URL MP4 mengembalikan HTTP 200 dengan tipe `video/mp4`
saat diperiksa pada 16 Desember 2026. Pada 21 Desember 2026 kelima sumber sudah ada di arsip lokal. Situs menyajikan lima video penuh dan satu potongan interior.

## File MP4

| Video | Ukuran perkiraan | URL file |
| --- | ---: | --- |
| Gardenville / Edelweiss | 23.1 MB | [New-Gardenville-Edelweiss-compressed.mp4](https://tamankopoindah.co.id/wp-content/uploads/2019/07/New-Gardenville-Edelweiss-compressed.mp4) |
| Video pada halaman Sherwood | 6.7 MB | [video-2023-02-15.mp4](https://tamankopoindah.co.id/wp-content/uploads/2023/02/video-2023-02-15.mp4) |
| Gardenville | 38.0 MB | [Salinan-TKI-Gardenvile.mp4](https://tamankopoindah.co.id/wp-content/uploads/2024/10/Salinan-TKI-Gardenvile.mp4) |
| Kawasan Sommerville | 20.3 MB | [Salinan-TKI-Kawasan-Sommerville.mp4](https://tamankopoindah.co.id/wp-content/uploads/2024/10/Salinan-TKI-Kawasan-Sommerville.mp4) |
| Serah terima Tradepoint | 23.7 MB | [Salinan-TKI-Serah-Terima-Trade-Point.mp4](https://tamankopoindah.co.id/wp-content/uploads/2024/10/Salinan-TKI-Serah-Terima-Trade-Point.mp4) |

Halaman sumber memakai URL subdomain staging. File pada domain utama juga
diperiksa dan dapat diakses. Tabel menggunakan domain utama.

Video Gardenville / Edelweiss yang sama direferensikan oleh beberapa halaman
cluster. Judul file dan penggunaan pada halaman tidak selalu menandakan isi
videonya khusus untuk klaster tersebut. Video Edelweiss 2019 ditempatkan di Beranda.

## Media yang dipakai

| Asal | Versi web | Penempatan |
| --- | --- | --- |
| Edelweiss 2019 | `frontend/public/media/edelweiss.mp4` | Pemutar Beranda, 2 menit 15 detik |
| Gardenville 2024 | `frontend/public/media/gardenville-2024.mp4` | Galeri Gardenville, arsip promosi lengkap 20 detik |
| Gardenville 2024 | `frontend/public/media/gardenville.mp4` | Gardenville, 9,5 detik |
| Video dari halaman Sherwood | `frontend/public/media/rumah-contoh.mp4` | Berita dan Sherwood, 26 detik |
| Kawasan Sommerville | `frontend/public/media/sommerville.mp4` | Hunian dan Sommerville, 15 detik |
| Serah terima Tradepoint | `frontend/public/media/tradepoint.mp4` | Komersial dan Tradepoint, 17 detik |

Pemutar Beranda berisi lima video dengan kontrol bawaan. MP4 baru dimuat setelah diklik. Potongan Gardenville 2024 memakai bagian interior dari detik 8,25 hingga 17,75 tanpa audio atau promo cicilan lama. Versi lengkap dapat dibuka terpisah di galeri Gardenville dengan keterangan tahun promosi.

## Tautan YouTube

Ketujuh ID dari HTML sumber mengembalikan judul dan metadata melalui YouTube oEmbed pada 21 Desember 2026. Pemutaran di luar situs bergantung pada YouTube. Daftar berikut mengelompokkan tautan menurut halaman sumber. Di situs baru, rekaman open house ada di Gardenville dan tautan YouTube serah terima ada di pemutar Beranda.

- Beranda: [8beakP0fJW8](https://www.youtube.com/watch?v=8beakP0fJW8),
  [K50ZyDiiFu4](https://www.youtube.com/watch?v=K50ZyDiiFu4),
  [M3x8fFb-EUg](https://www.youtube.com/watch?v=M3x8fFb-EUg),
  [h1dPFaAEzYg](https://www.youtube.com/watch?v=h1dPFaAEzYg).
- Gardenville: [5fAedBPFfLM](https://www.youtube.com/watch?v=5fAedBPFfLM),
  [HwRmQ0jpsr0](https://www.youtube.com/watch?v=HwRmQ0jpsr0).
- Blossomville: [t_GsEZBDCZE](https://www.youtube.com/watch?v=t_GsEZBDCZE).

Wawancara BCA di Berita mengarah ke [Reel Instagram yang ditautkan beranda resmi](https://www.instagram.com/reel/DJS4ELLs8cx/).

Detail URL asal, halaman yang mereferensikan, ukuran byte, dan hasil pemeriksaan
HTTP disimpan di `assets/video-sources.json`.
