# Gardenville 3D

Peta di halaman Hunian selalu terbuka di bawah pilihan klaster. Halaman `/peta/` memakai komponen yang sama. Sepuluh lokasi mengikuti posisi penanda pada gambar brosur 960 × 678. Setelah memperbesar peta atau memilih klaster seperti Sherwood, gunakan **Kembali** atau tekan Escape saat fokus ada di peta untuk mengembalikan skala, posisi, dan keterangan awal. Pilih Gardenville dari peta atau daftar untuk masuk ke tampilan kawasan. Deretan delapan rumah mengikuti susunan tipe Elara pada model SketchUp. Tampilan ini menggambarkan satu deret rumah di Gardenville.

Pilih **Dari jalan** untuk melihat fasad setinggi mata. Tombol **Sisi kiri**, **Depan rumah**, dan **Sisi kanan** memindahkan kamera di sepanjang jalan. Pilih **Kawasan** untuk kembali ke tampilan dari atas. Tombol **Lihat tipe rumah** membuka Flora. Panah kiri dan kanan, nama tipe, atau sapuan pada baris nama dapat digunakan untuk beralih antara Elara, Edelweiss, Calista, Flora, dan Peony C. Tombol 3D pada detail Flora langsung membuka rumah. Kesembilan lantai dapat dilihat sebagai denah 3D. Tombol **Rumah terbuka** menampilkan kedua lantai secara terpisah dalam satu tampilan untuk tipe dua lantai. Pilih **Masuk** untuk melihat ruangan dari dalam, lalu pilih salah satu ruangan di atas atau kembali ke denah. Saat berpindah model, pilihan Pagi, Sore, atau Malam tetap berlaku.

Tampilan luar Flora menggunakan model 7 × 12 m milik Taman Kopo Indah. Dua potongan lantai dibuat ulang dari denah Flora di halaman 8 brosur Gardenville. Tujuh lantai lain mengikuti gambar denah lokal Elara, Edelweiss A, Calista, dan Peony C. Tinggi dinding pada mode interior, penataan perabot, jalan, tanaman dan pencahayaan bersifat ilustratif. Gunakan denah pemasaran untuk merujuk ukuran bangunan. Gambar interior di samping model berasal dari materi Flora yang disediakan tim pemasaran.

## Menyiapkan ulang aset

Berkas untuk situs sudah tersedia di `frontend/public/media/flora/`. Langkah berikut hanya diperlukan saat mengubah model. Jalankan dari akar proyek dengan Blender 5.1, Python 3.13 yang memiliki NumPy, SciPy, dan embreex, serta dependensi Node proyek.

```powershell
New-Item -ItemType Directory -Force -Path '.astro/site-tests/flora'
$source = 'C:\Users\arief\Downloads\ImageToStl.com_3D Tipe Flora 7x12\3D Tipe Flora 7x12.blend'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' -b --factory-startup --disable-autoexec $source --python-exit-code 1 -P scripts/prepare-flora.py
python scripts/bake-flora.py 32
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
foreach ($lantai in 'floor1','floor2','elara-1','calista-1','calista-2','edelweiss-1','edelweiss-2','peony-1','peony-2') {
  $samples = if ($lantai.StartsWith('floor')) {18} else {16}
  python scripts/bake-flora.py $samples $lantai
  if ($LASTEXITCODE) { throw "Gagal menyiapkan $lantai" }
}
python scripts/open-house.py
node scripts/flora-textures.mjs
```

`garden_plans.py` menyiapkan sembilan lantai untuk web dengan perabot dari `flora_interiors.py`. `prepare-flora.py` juga menggunakan perabot ini untuk dua lantai Flora di Blender. Hasil kerja Blender dan data antara ada di `.astro/site-tests/flora/`. Salinan Blender yang sudah diperbarui ada di `assets/model/Flora-Gardenville-interior.blend`. Direktori ini diabaikan Git. Simpan salinan perubahan manual sebelum memperbarui model.

## Material dan langit

Tekstur jadi sudah tersedia di folder publik. Untuk membuat ulang detail permukaan, siapkan Amber Oak, Linen Material, Concrete Material, dan Plaster versi 2K dalam koleksi lokal [BlenderKit](https://www.blenderkit.com/docs/licenses/) di `~/blenderkit_data/materials`. Gunakan HDRI [Kloofendal 48d Partly Cloudy](https://polyhaven.com/a/kloofendal_48d_partly_cloudy) dari Poly Haven (CC0) sebagai langit ilustratif. Simpan berkas HDR 2K sebagai `.astro/site-tests/flora/kloofendal.hdr`.

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe'
& $blender --background --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/gardenville-materials.py
node scripts/gardenville-detail.mjs
& $blender --background --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/gardenville-sky.py
node scripts/gardenville-sky.mjs
```

Blender menghitung detail permukaan dari tekstur kayu, kain, beton dan plester. Tiga kanal `relief.webp` berukuran 256 x 256 menyimpan detail yang digunakan bersama. Langit dan pantulan di jendela kawasan memakai satu gambar 2048 x 512 atau 1024 x 256. Tur dapat berjalan saat kedua tekstur ini belum dimuat. Saat mengekspor interior, Embree menghitung satu pantulan cahaya tidak langsung pada permukaan ruang.

## Pemutar

`FloraTour.astro` baru mengimpor `scripts/flora.ts` saat pemutar diminta. Setiap pilihan memuat geometri, tekstur dan peta pencahayaan yang sesuai. Hanya tampilan deretan rumah yang memuat geometri tambahan untuk lanskap, jalan dan dedaunan. Deretan rumah memakai ulang geometri Elara dengan orientasi berselang-seling. Tekstur utama di layar kecil menggunakan setengah resolusi desktop. Peta pencahayaan menyimpan kontribusi lampu dan cahaya sore. Kanal biru menyimpan cahaya pagi untuk interior dan oklusi ambien untuk eksterior. Saat ekspor, sinar matahari melewati kaca dengan dinding setinggi ruang dan atap tertutup. Kain memakai koordinat UV untuk menyimpan intensitas sinar pagi dan sore. Di luar jendela, render Elara 480 piksel berfungsi sebagai latar ilustratif. Jika gambar belum tersedia, pemutar tetap bekerja dengan latar langit. Perubahan suasana memakai data yang sudah diunduh. Posisi kamera per ruangan tersimpan di `frontend/src/data/interior.ts`.

Pemutar menggambar delapan rumah dalam dua perintah WebGL untuk dinding dan kaca jika perangkat mendukung instancing. Pada perangkat lain setiap rumah digambar bergiliran. Setelah empat frame lambat beruntun, resolusi saat bergerak turun menjadi 72% di setiap sumbu. Saat kamera dan cahaya berhenti berubah, pemutar menggambar ulang dengan resolusi penuh lalu berhenti. Detail di atas garis potong denah menggunakan kode permukaan 11–13. Versi rumah terbuka tidak menyertakan geometri ini. Kode 14 menyimpan warna kain dengan bayangan yang dihitung sebelum pengiriman. Kode 15 menandai selimut bermotif.

Ketika membangun situs, `version-media.mjs` menyimpan salinan gzip setiap model dengan akhiran `.packed.bin`. Peramban yang mendukung `DecompressionStream` memuat salinan terkompresi terlebih dahulu. Berkas `.bin` asli tetap tersedia untuk peramban lain atau bila dekompresi gagal. Jalankan `node scripts/check-site.mjs` setelah build untuk memeriksa kesamaan isi kedua versi.

Kedua transisi awan menunggu hingga model selesai digambar dan WebGL lolos pemeriksaan. Jika terjadi kegagalan atau permintaan melewati 45 detik, pemutar menampilkan gambar cadangan dan tombol untuk mencoba lagi. Pengaturan pengurangan gerak melewati animasi.

Pengguna dapat menarik model, mencubit atau memakai roda tetikus untuk memperbesar, dan menggeser posisi dengan Shift sambil menarik saat model diperbesar. Tombol Home mengembalikan kamera ke posisi awal.

Format geometri little-endian berisi tiga bilangan uint32 untuk jumlah verteks, indeks bidang padat, dan indeks bidang kaca. Setiap verteks berisi XYZ int16 dalam milimeter, UV uint16 ternormalisasi, RGB uint8, dan satu byte jenis permukaan. Setelah itu ada indeks uint16 dan titik selubung cembung XYZ int16 untuk membingkai model. Berkas lanskap `jalan.bin` tidak memerlukan selubung tersendiri. `scripts/check-site.mjs` memeriksa aset hasil build, indeks geometri dan tombol peta.
