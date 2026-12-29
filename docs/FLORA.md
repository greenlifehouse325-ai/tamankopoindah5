# Gardenville 3D

Peta di halaman Hunian selalu terbuka di bawah pilihan klaster. Halaman `/peta/` memakai komponen yang sama. Sepuluh lokasi mengikuti posisi penanda pada gambar brosur 960 × 678. Setelah memperbesar peta atau memilih klaster seperti Sherwood, gunakan **Kembali** atau tekan Escape saat fokus ada di peta untuk mengembalikan skala, posisi, dan keterangan awal. Pilih Gardenville dari peta atau daftar untuk masuk ke tampilan kawasan. Deretan delapan rumah mengikuti susunan tipe Elara pada model SketchUp. Dari jalan atau dari jendela, rumah seberang menggunakan model Elara yang sama, disusun sebagai ilustrasi. Posisi unit dan pandangan tiap jendela belum mewakili nomor kavling tertentu.

Pilih **Dari jalan** untuk melihat fasad setinggi mata. Tombol **Sisi kiri**, **Depan rumah**, dan **Sisi kanan** memindahkan kamera di sepanjang jalan. Pilih **Kawasan** untuk kembali ke tampilan dari atas. Tombol **Lihat tipe rumah** membuka Flora. Panah kiri dan kanan, nama tipe, atau sapuan pada baris nama dapat digunakan untuk beralih antara Elara, Edelweiss, Calista, Flora, dan Peony C. Tombol 3D pada detail Flora langsung membuka rumah. Kesembilan lantai dapat dilihat sebagai denah 3D. Tombol **Rumah terbuka** menampilkan kedua lantai secara terpisah dalam satu tampilan untuk tipe dua lantai. Pilih **Masuk** untuk melihat ruangan dari dalam, lalu pilih salah satu ruangan di atas atau kembali ke denah. Saat berada di dalam rumah, gunakan tombol **W A S D** atau seret kendali **Jalan**. Geser gambar untuk menoleh. Tombol reset mengembalikan posisi awal di ruangan terpilih. Untuk berpindah lantai di Flora, Edelweiss, Calista dan Peony C, berjalanlah menuju anak tangga atau pilih **Naik tangga** atau **Turun tangga**. Kamera mengikuti tangga sampai ke lorong dan kendali jalan aktif kembali. Elara memiliki satu lantai. Saat berpindah model, pilihan Pagi, Sore, atau Malam tetap berlaku.

Tampilan luar Flora menggunakan model 7 × 12 m milik Taman Kopo Indah. Dua potongan lantai dibuat ulang dari denah Flora di halaman 8 brosur Gardenville. Tujuh lantai lain mengikuti gambar denah lokal Elara, Edelweiss A, Calista, dan Peony C. Tinggi dinding pada mode interior, penataan perabot, jalan, tanaman dan pencahayaan bersifat ilustratif. Gunakan denah pemasaran untuk merujuk ukuran bangunan. Gambar interior di samping model berasal dari materi Flora yang disediakan tim pemasaran.

## Menyiapkan ulang aset

Berkas untuk situs sudah tersedia di `frontend/public/media/flora/`. Langkah berikut hanya diperlukan saat mengubah model. Jalankan dari akar proyek dengan Blender 5.1, Python 3.13 yang memiliki NumPy, SciPy, Shapely 2 dan embreex, serta dependensi Node proyek. Ekspor mobil, mesin kopi dan tanaman dari pustaka BlenderKit lokal terlebih dahulu. Skrip membaca folder yang berawalan `car-004`, `espresso-coffe`, dan `decorative-vase` di `~/blenderkit_data/models/`. Berkas sumber dan hasil ekspor terpisah tetap di komputer pembuat.

```powershell
New-Item -ItemType Directory -Force -Path '.astro/site-tests/flora'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/gardenville-props.py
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
python scripts/walkable.py
foreach ($lantai in 'floor1','floor2','elara-1','calista-1','calista-2','edelweiss-1','edelweiss-2','peony-1','peony-2') {
  $samples = if ($lantai.StartsWith('floor')) {36} else {20}
  python scripts/bake-flora.py $samples $lantai
  if ($LASTEXITCODE) { throw "Gagal menyiapkan $lantai" }
}
python scripts/open-house.py
node scripts/flora-textures.mjs
```

`garden_plans.py` menyiapkan sembilan lantai untuk web dengan perabot dari `flora_interiors.py`. `prepare-flora.py` juga menggunakan perabot ini untuk dua lantai Flora di Blender. Hasil kerja Blender dan data antara ada di `.astro/site-tests/flora/`. Salinan Blender yang sudah diperbarui ada di `assets/model/Flora-Gardenville-interior.blend`. Direktori ini diabaikan Git. Simpan salinan perubahan manual sebelum memperbarui model.

Tombol **×** dan **Escape** mundur satu tingkat. Dari ruangan atau foto besar, pengunjung kembali ke denah. Dari denah kembali ke tampak luar. Bila tur dimulai di peta, pengunjung kembali ke kawasan sebelum keluar. Dari tampilan jalan, tombol ini juga kembali ke kawasan.

### Interior Flora di Blender

Uji ruang keluarga dan dapur memakai denah lantai satu yang sama dengan tur. File kerja lokal `assets/model/Flora-Gardenville-Studio.blend` menyimpan dua kamera dan gambar fasad Flora sebagai latar ilustrasi. Dokumen Blender dan gambar penuh tetap di komputer. Galeri memakai WebP 960 × 720 yang dimuat setelah pengunjung memilih gambar.

Untuk menyunting melalui Codex, buka salinan studio di Blender 5.1. Tekan **N** di viewport, pilih **MCP for Blender** lalu **Connect to MCP server**. Pakai koneksi lokal 127.0.0.1 pada port 9876. Pilih **Disconnect** setelah selesai. Kode pengaturan material dan lampu ada di `scripts/flora-studio.py`. Menjalankan ulang skrip tersebut akan membuat ulang dekorasi dan pencahayaan studio, jadi simpan suntingan manual secara terpisah.

Setelah menjalankan alur dasar di atas, jalankan langkah berikut dari direktori proyek untuk mereproduksi hasil studio. Langkah `prepare` menghasilkan salinan sementara di `.astro`. Untuk memakai revisi manual di Blender, lewati langkah itu dan arahkan `$scene` ke file revisi. Pengaturan UV, geometri dan tekstur harus dihasilkan bersama.

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe'
$batch = @('--background','--factory-startup','--disable-autoexec','--python-exit-code','1')
$scene = '.astro/site-tests/flora/studio.blend'
& $blender @batch --python scripts/flora-cycles.py -- prepare
if ($LASTEXITCODE) { throw 'Persiapan studio gagal' }
foreach ($step in 'render','export') {
  & $blender @batch $scene --python scripts/flora-cycles.py -- $step
  if ($LASTEXITCODE) { throw "Gagal menjalankan $step" }
}
python scripts/bake-flora.py 36 floor1 --studio
if ($LASTEXITCODE) { throw 'Pembuatan denah dan UV gagal' }
& $blender @batch $scene --python scripts/flora-cycles.py -- bake
if ($LASTEXITCODE) { throw 'Penghitungan cahaya gagal' }
python scripts/flora-irradiance.py
if ($LASTEXITCODE) { throw 'Pemetaan cahaya gagal' }
node scripts/flora-studio.mjs
```

Proses ekspor mengambil dekorasi studio yang ditandai `studio` dengan bentuk kotak atau profil putar. Model tur memakai versi sederhana tanpa bevel dan menggabungkan objek ke dalam satu berkas. Cycles menghitung cahaya lembut pada salinan bidang sesuai UV tur. Cahaya matahari langsung tetap memakai peta pagi dan sore yang dikendalikan pemutar. Setelah perubahan pada geometri dasar, buat ulang denah dan jalankan kembali langkah studio terakhir agar UV dan bayangan cocok.

### Gerak di dalam rumah

Lintasan di `frontend/src/scripts/stairs.ts` menyimpan titik tengah tangga tiap lantai dalam meter. Kamera mengikuti lintasan saat pengguna melintasi ujung tangga ke arah yang benar. Di antara kedua lintasan, tur mengganti model lantai sambil mempertahankan gambar sebelumnya dan suasana cahaya. Periksa titik awal dan akhir lintasan setiap kali posisi tangga atau pagar diubah. `node scripts/check-tour.mjs` juga memeriksa bahwa kedelapan akses terhubung dengan lorong utama.

`walkable.py` membuat `frontend/src/data/walkable.json` dari geometri setiap lantai. Sel berukuran 2,5 cm. Skrip memeriksa bahwa lokasi awal semua ruangan per lantai dapat saling dicapai. Jalankan ulang setelah memindahkan dinding atau perabot. Saat tur dibuka, hanya kisi lantai terpilih yang diekstrak. Data `walls` menyimpan batas dinding penuh dalam koordinat lokal. Pemutar memeriksa bidang pandang di sisi depan dan belakang sebelum menggambar deret rumah di luar.

## Interior Flora

Denah halaman 8 dan foto interior Flora menjadi acuan meja makan, lampu gantung, panel tempat tidur, kabinet dapur dan taman dalam. Fungsi di `interior_details.py` membuat bentuk tiga dimensi, termasuk sandaran melengkung dan lampu cincin. Untuk lantai Flora, proses ekspor menghitung 18 sampel cahaya pantul per titik serta menghaluskan derau tiap bidang secara terpisah. Shader memakai kanal biru penanda lantai untuk membedakan ubin Flora dari parket tipe lain. Pola batu dan pantulan bergerak mengikuti pandangan. Peta cahaya tetap sama saat kamera bergerak.

## Material dan langit

Tekstur jadi sudah tersedia di folder publik. Untuk membuat ulang detail permukaan, siapkan Amber Oak, Linen Material, Concrete Material, dan Plaster versi 2K dalam koleksi lokal [BlenderKit](https://www.blenderkit.com/docs/licenses/) di `~/blenderkit_data/materials`. Gunakan HDRI [Kloofendal 48d Partly Cloudy](https://polyhaven.com/a/kloofendal_48d_partly_cloudy) dari Poly Haven (CC0) sebagai langit ilustratif. Simpan berkas HDR 2K sebagai `.astro/site-tests/flora/kloofendal.hdr`.

```powershell
$blender = 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe'
& $blender --background --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/gardenville-materials.py
node scripts/gardenville-detail.mjs
& $blender --background --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/gardenville-sky.py
node scripts/gardenville-sky.mjs
```

Blender menghitung detail permukaan dari tekstur kayu, kain, beton dan plester. Tiga kanal `relief.webp` berukuran 512 x 512 menyimpan detail yang digunakan bersama. Langit dan pantulan di jendela kawasan memakai satu gambar 2048 x 512 atau 1024 x 256. Tur dapat berjalan saat kedua tekstur ini belum dimuat. Saat mengekspor interior, Embree menghitung satu pantulan cahaya tidak langsung pada permukaan ruang. Jendela menjadi sumber cahaya bidang dengan dua belas sampel berstrata. Cahaya dari lampu baca, lampu gantung, lampu rak dan lampu berdiri diuji terhadap geometri penuh sebelum disimpan dalam tekstur.

`surface.webp` (1024 × 1024) dan `surface-mobile.webp` (512 × 512) memuat detail arah permukaan serta variasi warna kayu, kain, plester dan beton. Keduanya dihasilkan bersama `relief.webp`. Pemutar hanya memilih satu ukuran. Data permukaan menggunakan slot tekstur berindeks 4 setelah detail dimuat. Model dapat ditampilkan tanpa tekstur tambahan ini.

Saat berada di dalam rumah, deret di luar memakai berkas Elara, jalan, dedaunan dan langit yang juga dipakai tampilan kawasan. Geometri tetap tiga dimensi dari kedua lantai. Tekstur jarak jauh menggunakan varian kecil. Jika aset lingkungan tidak tersedia, tur interior tetap berjalan dengan pemandangan latar sederhana.

## Pohon, jalan, dan bahan interior

`scripts/garden_trees.py` membuat akar, batang, percabangan, dan pucuk tiga dimensi secara deterministik. Tajuk memakai kelompok daun berpotongan dengan bagian transparan. Pohon di tepi jalan mendapat lebih banyak percabangan daripada pohon di belakang rumah. Saat mengekspor unit, batang asli menjadi acuan titik tanam. Setiap rumah di deretan Elara memutar pohon mengelilingi titik itu dengan sudut berbeda.

`node scripts/gardenville-foliage.mjs` dijalankan otomatis pada akhir `flora-textures.mjs`. Jika belum ada di folder kerja sementara, skrip mengambil bahan CC0 dari Poly Haven. Sumbernya [Island Tree 02](https://polyhaven.com/a/island_tree_02), [Asphalt 02](https://polyhaven.com/a/asphalt_02), [Leafy Grass](https://polyhaven.com/a/leafy_grass) dan [Pavement 02](https://polyhaven.com/a/pavement_02). Tur hanya membaca atlas lokal `daun.webp` berukuran 2048 × 1024 atau `daun-mobile.webp` berukuran 1024 × 512. Tiga kelompok daun, kulit kayu, permukaan jalan, rumput, batu dan daun tanaman dalam rumah menggunakan satu slot tekstur.

Prinsip [kelompok daun SpeedTree](https://docs.unity.com/en-us/speedtree-modeler/10/clusters) dan [animasi vegetasi NVIDIA](https://developer.nvidia.com/gpugems/gpugems3/part-iii-rendering/chapter-16-vegetation-procedural-animation-and-shading-crysis) diterapkan dengan dua osilator pegas teredam. Akar tertahan dan ujung ranting lebih lentur. Gerak merupakan simulasi angin ringan. Bayangan memakai proyeksi pagi dan sore yang disimpan saat tur dimuat, dengan sedikit pergeseran pada aspal.

`scripts/cloth_normals.py` menyimpan arah permukaan kain dalam dua byte menggunakan proyeksi oktahedral. Dua byte sisanya menyimpan pencahayaan langsung pagi dan sore. Shader menguraikan keduanya sebelum interpolasi. Saat memeriksa model, amati perubahan kilau di tepi bantal saat memutar pandangan, lalu bandingkan dengan kayu, plester, baja dan kaca di sudut yang sama. Acuan karakter kain berasal dari [model kain Filament](https://google.github.io/filament/main/filament.html#materialsystem/clothmodel).

## Pemutar

`FloraTour.astro` baru mengimpor `scripts/flora.ts` saat pemutar diminta. Setiap pilihan memuat geometri, tekstur dan peta pencahayaan yang sesuai. Saat membuka denah, pemutar menunda pengunduhan lingkungan sampai pengguna masuk ke ruangan. Di ponsel, pemutar mengirim tekstur permukaan, dedaunan, dan pencahayaan lingkungan ke GPU secara bertahap. Deretan rumah memakai ulang geometri Elara dengan orientasi berselang-seling. Tekstur utama di layar kecil menggunakan setengah resolusi desktop. Peta pencahayaan menyimpan kontribusi lampu dan cahaya sore. Kanal biru menyimpan cahaya pagi untuk interior dan oklusi ambien untuk eksterior. Saat ekspor, sinar matahari melewati kaca dengan dinding setinggi ruang dan atap tertutup. Kain memakai koordinat UV untuk menyimpan intensitas sinar pagi dan sore. Rumah di seberang jendela memakai geometri Elara dan tekstur resolusi kecil. Latar langit ditampilkan selama pemuatan. Perubahan suasana memakai data yang sudah diunduh. Posisi kamera per ruangan tersimpan di `frontend/src/data/interior.ts`.

Pada tampilan jalan, WebGL menghitung bayangan pagi dan sore satu kali saat model dibuka. Dua kanal tekstur menyimpan hasil proyeksi yang dipakai seluruh deret. Pada tampilan dalam rumah, slot tekstur yang sama menampung pantulan lantai. Pantulan memakai target terpisah hingga 55 ribu piksel di ponsel dan 276 ribu di desktop. Saat resolusi turun, pemutar juga melewati langkah pantulan sampai kamera berhenti.

Dalam tampilan jalan dan dari jendela, pemutar memilih rumah yang memotong bidang pandang. Batas tiap rumah mencakup atap, pohon, dan jangkauan angin. Saat perangkat mendukung instancing, dua perintah WebGL menggambar dinding dan kaca untuk rumah terpilih. Perangkat lain menggambar tiap rumah secara bergiliran.

Batas gambar utama sekitar 870 ribu piksel di ponsel dan 3,1 juta piksel di desktop. Saat waktu antarbingkai sering melebihi 23 milidetik selama gerakan, resolusi turun ke 76% per sisi, lalu 57% di ponsel bila perlu. Pemutar mengembalikan ketajaman penuh 115 milidetik setelah gerakan selesai. Pendekatan ini mengikuti [panduan WebGL tentang ukuran buffer gambar](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices#consider_rendering_to_a_smaller_back_buffer).

Pada tampilan jalan dan ruangan yang menghadap luar, hembusan angin diperbarui dengan frekuensi lebih rendah. Pantulan lantai dipakai ulang selama hanya daun yang bergerak. Animasi angin berhenti saat tab tersembunyi, model di luar layar, tur ditutup, atau pengurangan gerak aktif. Detail di atas garis potong denah menggunakan kode permukaan 11–13. Versi rumah terbuka tidak menyertakan geometri ini. Kode 14 menyimpan warna kain dengan bayangan yang dihitung sebelum pengiriman. Kode 15 menandai kain bermotif. Jenis 16–19 menyimpan normal mobil dengan proyeksi oktahedral di UV. Jenis 20 menandai kayu pohon, 21 dan 22 menandai dua kerapatan ranting berdaun. Pada bidang bertekstur, byte pertama RGB membedakan permukaan kayu, batu, plester, genting, dan lantai.

Ketika membangun situs, `version-media.mjs` menyimpan salinan gzip setiap model dengan akhiran `.packed.bin`. Peramban yang mendukung `DecompressionStream` memuat salinan terkompresi terlebih dahulu. Berkas `.bin` asli tetap tersedia untuk peramban lain atau bila dekompresi gagal. Jalankan `node scripts/check-site.mjs` setelah build untuk memeriksa kesamaan isi kedua versi.

Kedua transisi awan menunggu hingga model selesai digambar dan WebGL lolos pemeriksaan. Jika terjadi kegagalan atau permintaan melewati 45 detik, pemutar menampilkan gambar cadangan dan tombol untuk mencoba lagi. Pengaturan pengurangan gerak melewati animasi.

Pengguna dapat menarik model, mencubit atau memakai roda tetikus untuk memperbesar, dan menggeser posisi dengan Shift sambil menarik saat model diperbesar. Tombol Home mengembalikan kamera ke posisi awal.

Format geometri little-endian berisi tiga bilangan uint32 untuk jumlah verteks, indeks bidang padat, dan indeks bidang kaca. Setiap verteks berisi XYZ int16 dalam milimeter, UV uint16 ternormalisasi, RGB uint8, dan satu byte jenis permukaan. Setelah itu ada indeks uint16 dan titik selubung cembung XYZ int16 untuk membingkai model. Berkas lanskap `jalan.bin` tidak memerlukan selubung tersendiri. `scripts/check-site.mjs` memeriksa aset hasil build, indeks geometri dan tombol peta.

## Data tur saat build

Tur di peta mengikuti pin dengan slug `gardenville` dan penanda `is_3d_entry`. Kunci model mengikuti slug unit. Peony C memakai model `peony`. Mengganti foto atau mengurutkan ulang daftar pin tidak mengganti rumah yang ditampilkan.

Bila `API_URL` tersedia, Astro membaca daftar publik `/api/v1/models3d` dan rincian tiap lantai yang dikenal. Kamera dari Rust sudah berpusat pada titik asal model. Grid memakai 40 sel per meter. Build memeriksa kesesuaian koordinat, dimensi dan format sebelum memakai data tersebut. Posisi kamera masuk ke HTML dan grid dimuat bersama modul tur saat dibuka. Perubahan dari dashboard baru tampil setelah build berikutnya.

Model, tekstur, dan lingkungan tetap berasal dari `frontend/public/media/flora`. ID unggahan media dari dashboard tidak otomatis mengganti geometri. Lantai tanpa rincian publik yang cocok menggunakan kamera serta grid lokal. Layanan yang tidak tersedia juga memakai cadangan lokal. Menonaktifkan pin peta dilakukan melalui `is_3d_entry`.

Uji setelah build dengan `node scripts/check-tour.mjs`. Untuk ikut memeriksa API lokal, atur `$env:API_URL='http://127.0.0.1:3000'` saat menjalankan pengujian. Pemeriksaan ini hanya membaca data.
