# Gardenville 3D

Peta di halaman Hunian selalu terbuka di bawah pilihan klaster. Halaman `/peta/` memakai komponen yang sama. Sepuluh lokasi mengikuti posisi penanda pada gambar brosur 960 × 678. Pilih Gardenville dari peta atau daftar untuk masuk ke tampilan kawasan. Deretan delapan rumah mengikuti susunan tipe Elara pada model SketchUp. Tampilan ini menggambarkan satu deret rumah di Gardenville.

Tombol **Lihat tipe rumah** membuka Flora. Panah kiri dan kanan, nama tipe, atau sapuan pada baris nama dapat digunakan untuk beralih antara Elara, Edelweiss, Calista, Flora, dan Peony C. Tombol 3D pada detail Flora langsung membuka rumah. Kesembilan lantai dapat dilihat sebagai denah 3D. Tombol **Rumah terbuka** menampilkan kedua lantai secara terpisah dalam satu tampilan untuk tipe dua lantai. Pilih **Masuk** untuk melihat ruangan dari dalam, lalu pilih salah satu ruangan di atas atau kembali ke denah. Saat berpindah model, pilihan Pagi, Sore, atau Malam tetap berlaku.

Tampilan luar Flora menggunakan model 7 × 12 m milik Taman Kopo Indah. Dua potongan lantai dibuat ulang dari denah Flora di halaman 8 brosur Gardenville. Tujuh lantai lain mengikuti gambar denah lokal Elara, Edelweiss A, Calista, dan Peony C. Tinggi dinding pada mode interior, penataan perabot, jalan, tanaman dan pencahayaan bersifat ilustratif. Gunakan denah pemasaran untuk merujuk ukuran bangunan. Gambar interior di samping model berasal dari materi Flora yang disediakan tim pemasaran.

## Menyiapkan ulang aset

Berkas untuk situs sudah tersedia di `frontend/public/media/flora/`. Langkah berikut hanya diperlukan saat mengubah model. Jalankan dari akar proyek dengan Blender 5.1, Python 3.13 yang memiliki NumPy, SciPy, dan embreex, serta dependensi Node proyek.

```powershell
New-Item -ItemType Directory -Force -Path '.astro/site-tests/flora'
$source = 'C:\Users\arief\Downloads\ImageToStl.com_3D Tipe Flora 7x12\3D Tipe Flora 7x12.blend'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' -b --factory-startup --disable-autoexec $source --python-exit-code 1 -P scripts/prepare-flora.py
python scripts/bake-flora.py 32
python scripts/bake-flora.py 30 floor1
python scripts/bake-flora.py 30 floor2
```

Untuk empat tipe lainnya, siapkan [SketchUp Importer 0.27.0](https://github.com/RedHaloStudio/Sketchup_Importer/releases/tag/0.27.0) untuk Windows. Tempatkan folder `sketchup_importer` di `.astro/site-tests/flora/importer/`. Modul Python dan kedua DLL SketchUp harus berada dalam folder yang sama. Skrip membaca berkas asli dari `D:\Asset_web\UNTUK WEBSITE\3D model`. Jalankan setelah membuat data Flora karena tahap ini juga menggunakan tanaman dan palet warna dari `model.json`.

```powershell
foreach ($index in 0,1,2,3) {
  python scripts/read-gardenville.py $index
  if ($LASTEXITCODE) { throw "Gagal membaca model $index" }
}
python scripts/prepare-gardenville.py
foreach ($tipe in 'calista','edelweiss','peony','elara') {
  python scripts/bake-flora.py 32 $tipe
  if ($LASTEXITCODE) { throw "Gagal menyiapkan $tipe" }
}
python scripts/gardenville-street.py
python scripts/garden_plans.py
foreach ($lantai in 'elara-1','calista-1','calista-2','edelweiss-1','edelweiss-2','peony-1','peony-2') {
  python scripts/bake-flora.py 16 $lantai
  if ($LASTEXITCODE) { throw "Gagal menyiapkan $lantai" }
}
python scripts/open-house.py
node scripts/flora-textures.mjs
```

`prepare-flora.py` menggunakan `flora_interiors.py` untuk dua lantai. Hasil kerja Blender dan data antara ada di `.astro/site-tests/flora/`. Salinan Blender yang sudah diperbarui ada di `assets/model/Flora-Gardenville-interior.blend`. Direktori ini diabaikan Git. Simpan salinan perubahan manual sebelum memperbarui model.

## Pemutar

`FloraTour.astro` baru mengimpor `scripts/flora.ts` saat pemutar diminta. Setiap pilihan memuat geometri, tekstur dan peta pencahayaan yang sesuai. Hanya tampilan deretan rumah yang memuat geometri tambahan untuk lanskap, jalan dan dedaunan. Deretan rumah memakai ulang geometri Elara dengan orientasi berselang-seling. Tekstur utama di layar kecil menggunakan setengah resolusi desktop. Peta pencahayaan menyimpan kontribusi lampu, cahaya sore dan oklusi ambien. Perubahan suasana memakai data yang sudah diunduh. Posisi kamera per ruangan tersimpan di `frontend/src/data/interior.ts`.

Kedua transisi awan menunggu hingga model selesai digambar dan WebGL lolos pemeriksaan. Jika terjadi kegagalan atau permintaan melewati 45 detik, pemutar menampilkan gambar cadangan dan tombol untuk mencoba lagi. Pengaturan pengurangan gerak melewati animasi.

Pengguna dapat menarik model, mencubit atau memakai roda tetikus untuk memperbesar, dan menggeser posisi dengan Shift sambil menarik saat model diperbesar. Tombol Home mengembalikan kamera ke posisi awal.

Format geometri little-endian berisi tiga bilangan uint32 untuk jumlah verteks, indeks bidang padat, dan indeks bidang kaca. Setiap verteks berisi XYZ int16 dalam milimeter, UV uint16 ternormalisasi, RGB uint8, dan satu byte jenis permukaan. Setelah itu ada indeks uint16 dan titik selubung cembung XYZ int16 untuk membingkai model. Berkas lanskap `jalan.bin` tidak memerlukan selubung tersendiri. `scripts/check-site.mjs` memeriksa aset hasil build, indeks geometri dan tombol peta.
