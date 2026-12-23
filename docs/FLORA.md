# Flora 3D

Halaman `/peta/` memakai peta kawasan dari brosur. Posisi penanda mengikuti gambar acuan 960 × 678. Pilih Gardenville untuk masuk ke model Flora. Di halaman Hunian, tombol di bawah Pilihan klaster dan tombol pada detail Flora membuka model secara langsung.

Tampilan luar menggunakan model 7 × 12 m milik Taman Kopo Indah. Dua potongan lantai dibuat ulang dari denah Flora di halaman 8 brosur Gardenville. Penataan perabot, tanaman dan pencahayaan bersifat ilustratif. Gambar interior di samping model berasal dari materi Flora yang disediakan tim pemasaran.

## Menyiapkan ulang aset

Berkas untuk situs sudah tersedia di `frontend/public/media/flora/`. Langkah berikut hanya diperlukan saat mengubah model. Jalankan dari akar proyek dengan Blender 5.1, Python yang memiliki NumPy, SciPy, dan embreex, serta dependensi Node proyek.

```powershell
$source = 'C:\Users\arief\Downloads\ImageToStl.com_3D Tipe Flora 7x12\3D Tipe Flora 7x12.blend'
& 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' -b --factory-startup --disable-autoexec $source --python-exit-code 1 -P scripts/prepare-flora.py
python scripts/bake-flora.py 48
python scripts/bake-flora.py 26 floor1
python scripts/bake-flora.py 26 floor2
node scripts/flora-textures.mjs
```

`prepare-flora.py` menggunakan `flora_interiors.py` untuk dua lantai. Hasil kerja Blender dan data antara ada di `.astro/site-tests/flora/`. Salinan kerja saat ini ada di `assets/model/Flora-Gardenville.blend`. Direktori ini diabaikan Git. Simpan salinan perubahan manual sebelum memperbarui model.

## Pemutar

`FloraTour.astro` baru mengimpor `scripts/flora.ts` saat pemutar diminta. Tiap tampilan memuat satu berkas geometri dan satu tekstur. Pengguna dapat menarik model, mencubit atau memakai roda tetikus untuk memperbesar, dan menggeser posisi dengan Shift sambil menarik saat model diperbesar. Tombol Home mengembalikan kamera ke posisi awal. Jika WebGL tidak tersedia, pengunjung dapat melihat tampak depan atau denah dan mencoba kembali.

Format geometri little-endian berisi tiga bilangan uint32 untuk jumlah verteks, indeks bidang padat, dan indeks bidang kaca. Setiap verteks berisi XYZ int16 dalam milimeter, UV uint16 ternormalisasi, RGB uint8, dan satu byte jenis permukaan. Setelah itu ada indeks uint16 dan titik selubung cembung XYZ int16 untuk membingkai model. `scripts/check-site.mjs` memeriksa aset hasil build, indeks geometri dan tombol peta.

