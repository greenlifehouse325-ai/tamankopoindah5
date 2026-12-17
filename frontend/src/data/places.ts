type Overview = { intro:string; facilities:string[]; captions:string[] };
const shared = ['Akses satu gerbang','Keamanan 24 jam','Jalur lari','Area olahraga','Taman tematik','Area bermain anak'];
const outdoor = ['Area olahraga','Taman bermain','Fasilitas umum'];

export const overview: Record<string,Overview> = {
  gardenville: {
    intro:'Aster punya dua kamar di satu lantai. Untuk keluarga yang butuh tiga atau empat kamar, ada tiga pilihan Peony.',
    facilities:['Taman bermain','Ruang terbuka hijau','Area olahraga','Keamanan dan CCTV 24 jam','Taman'],
    captions:['Deretan rumah','Ruang makan dan tangga','Ruang tamu','Ruang keluarga','Kamar tidur','Meja kerja','Taman bermain','Gazebo','Gerbang klaster'],
  },
  'blossomville-townhouse': {
    intro:'Dua pilihan Rosella, masing-masing dengan empat kamar tidur dan tempat parkir untuk dua mobil. Perbedaannya ada pada luas tanah dan bangunan.',
    facilities:['Akses satu gerbang','Keamanan 24 jam','Ruang terbuka hijau','Taman bermain'],
    captions:['Rosella B','Gerbang Blossomville','Taman bermain','Jalan lingkungan'],
  },
  'grand-sommerville': {
    intro:'Alpine menempatkan ruang makan di sisi halaman. Lihat hubungan antara ruang keluarga, meja makan, dan taman di dalam denah.',
    facilities:['Desain interior','Ruang yang luas','Minim sekat','Cahaya alami','Sirkulasi udara','Lokasi klaster'],
    captions:['Tampak depan Alpine','Ruang makan dan halaman','Ruang keluarga','Kamar utama','Sisi lain kamar utama'],
  },
  sherwood: {
    intro:'Rosemary Garden punya tiga kamar tidur dalam dua lantai. Di sekitar rumah ada taman bermain dan alat olahraga luar ruang.',
    facilities:['Taman bermain','Area olahraga','Ruang terbuka hijau','Akses kawasan'],
    captions:['Rosemary Garden','Jalan depan rumah','Deretan rumah','Kunci pintu digital','Taman bermain','Area olahraga','Clover'],
  },
  'pinewood-soho': {
    intro:'Satu alamat untuk ruang pamer dan tempat tinggal. Bangunan dua lantai ini punya dua kamar tidur dan satu tempat parkir.',
    facilities:shared,
    captions:['Ruang usaha','Tampak sudut','Deretan unit'],
  },
  tradepoint: {
    intro:'Unit selebar 6 atau 8 meter di lahan sepanjang 25 meter. Pilih ruang terbuka di lantai dasar atau tambahkan kantor di lantai atas.',
    facilities:shared,
    captions:['Foto deretan unit','Bagian depan unit','Rancangan fasad','Akses dari jalan'],
  },
  'pinewood-redwood': {
    intro:'Lihat deretan rumah di Pinewood dan Redwood, lalu cocokkan posisi blok dengan peta kawasan. Tipe Magnolia memiliki luas bangunan 131 m².',
    facilities:outdoor,
    captions:['Tipe Magnolia','Jalan lingkungan'],
  },
  sommerville: {
    intro:'Orchid adalah rumah satu lantai dengan dua kamar tidur. Luas bangunannya 51 m² di atas lahan 102 m².',
    facilities:outdoor,
    captions:['Rancangan Orchid','Foto rumah Orchid'],
  },
  springville: {
    intro:'Ebony dan Acacia sama-sama satu lantai dengan dua kamar tidur. Bandingkan ukuran ruang keluarga dan halaman pada kedua denah.',
    facilities:outdoor,
    captions:['Rancangan Acacia','Rancangan Ebony','Foto rumah Ebony','Foto rumah Acacia'],
  },
};

type Landmark = {intro:string; nearby:[string,string][]; extra:string; caption:string};
export const landmarks:Record<string,Landmark> = {
  'akses-tol': {
    intro:'Gerbang Tol Margaasih Timur menghubungkan Taman Kopo Indah dengan Tol Soroja. Buka peta untuk memilih jalan dari lokasi Anda.',
    nearby:[['Gerbang Tol Margaasih Timur','Gerbang Tol Margaasih Timur']],
    extra:'peta/peta-kawasan-taman-kopo-indah-v',caption:'Jalur tol dan posisi klaster TKI V',
  },
  'ruang-hijau': {
    intro:'Ada area bermain di Gardenville, Blossomville, dan Sherwood. Untuk duduk sejenak, lihat juga gazebo di taman Gardenville.',
    nearby:[['Gardenville','Gardenville Taman Kopo Indah V'],['Sherwood','Sherwood Taman Kopo Indah V']],
    extra:'fasilitas/taman-bermain/taman-bermain-foto-horizontal',caption:'Area bermain anak',
  },
  olahraga: {
    intro:'Selain kolam renang kawasan, ada lapangan di Gardenville dan alat olahraga di Sherwood. Tanyakan jam buka dan akses tamu sebelum datang.',
    nearby:[['Kolam renang','Kolam renang Taman Kopo Indah'],['Sherwood','Sherwood Taman Kopo Indah V']],
    extra:'cluster/sherwood/fasilitas/rosemary-taman-olahraga',caption:'Area olahraga di Sherwood',
  },
  'kesehatan-pendidikan': {
    intro:'Rumah Sakit Unggul Karsa Medika dan Talenta School berada di sekitar Taman Kopo Indah. Pilih tujuan untuk melihat lokasinya.',
    nearby:[['RS Unggul Karsa Medika','Rumah Sakit Unggul Karsa Medika'],['Talenta School','Talenta School Taman Kopo Indah']],
    extra:'peta/peta-kawasan-taman-kopo-indah-v',caption:'Posisi klaster di Taman Kopo Indah V',
  },
  kuliner: {
    intro:'Cari tempat minum kopi, makan siang, atau makan bersama keluarga di sekitar kompleks. Jam buka mengikuti masing-masing tempat.',
    nearby:[['Cari kafe','Kafe Taman Kopo Indah'],['Cari restoran','Restoran Taman Kopo Indah']],
    extra:'berita/properti/rumah-dan-area-komersial',caption:'Area komersial di lingkungan TKI',
  },
  'kebutuhan-harian': {
    intro:'Untuk belanja harian ada Borma dan Griya. Di sekitar kompleks juga ada bank, Samsat Outlet dan kantor pos.',
    nearby:[['Borma','Borma Taman Kopo Indah'],['Griya','Griya Taman Kopo Indah'],['Samsat Outlet','Samsat Outlet Taman Kopo Indah'],['Kantor pos','Kantor Pos Taman Kopo Indah']],
    extra:'fasilitas/layanan-publik/samsat-dan-kantor-pos',caption:'Samsat Outlet dan kantor pos',
  },
};

// File pasangan memiliki keterangan sendiri agar versi foto dan ilustrasi bisa dibedakan.
export const gardenAlbum = [
  ['eksterior/aster-foto-unit-depan','Teras Aster'],
  ['eksterior/aster-foto-deretan-unit','Deretan Aster'],
  ['eksterior/aster-render-view-02','Ilustrasi Aster'],
  ['eksterior/camellia-foto-unit-horizontal','Fasad Camellia'],
  ['eksterior/peony-foto-unit-horizontal','Tampak depan Peony'],
  ['eksterior/peony-foto-unit-vertikal','Deretan Peony'],
  ['eksterior/deretan-unit-vertikal','Rumah dari arah taman'],
  ['eksterior/kawasan-render','Ilustrasi jalan klaster'],
  ['interior/ruang-keluarga-versi-cluster','Ruang keluarga'],
  ['interior/area-makan-dan-dapur','Rak dan meja dapur'],
  ['interior/kamar-mandi','Sudut ruang makan'],
  ['interior/area-tangga','Tangga menuju kamar'],
  ['interior/area-baca','Sudut baca'],
  ['interior/ruang-keluarga-dengan-penghuni','Suasana kamar'],
  ['fasilitas/lapangan-olahraga','Lapangan olahraga'],
  ['fasilitas/kawasan-taman','Jalan di tepi taman'],
];

const grandIcons=['rumah','desain-rumah','tiga-garis','kilau','gelombang','pin-lokasi'];
const sharedIcons=['one-gate-system','keamanan','jogging-track','olahraga','taman','taman-bermain'];
export function featureIcon(slug:string,i:number) {
  if (slug==='grand-sommerville') return 'cluster/grand-sommerville/ikon/'+grandIcons[i];
  if (slug==='pinewood-soho' || slug==='tradepoint') return 'ui/ikon-fasilitas/'+sharedIcons[i];
}
export const specIcons:Record<string,string>={
  'Kamar tidur':'kamar-tidur','Kamar mandi':'kamar-mandi',Parkir:'carport',Lantai:'lantai',
};
