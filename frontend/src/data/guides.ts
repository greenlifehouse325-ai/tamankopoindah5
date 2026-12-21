import type { ComponentProps } from 'astro/types';
import type PageGuide from '../components/PageGuide.astro';
import { picks, articleUrl, cluster, clusterUrl, type Article } from './estate';

type Guide = ComponentProps<typeof PageGuide>;
const compare = {label:'Bandingkan dua tipe rumah',href:'/hunian/#panduan'};
const unit = (slug:string, id:string) => {
  const place = cluster(slug);
  const item = place.units.find(u=>u.slug===id);
  if (!item) throw new Error('Tipe rumah tidak ditemukan '+id);
  return {label:item.name+' · '+place.name,href:clusterUrl(place,id)};
};

export const clusterGuides:Record<string,Guide> = {
  gardenville: {
    label:'Pilihan lain di Gardenville', title:'Tiga kamar di', accent:'Peony C.',
    intro:'Butuh tiga kamar dan dua tempat parkir? Lihat denah Peony C atau tonton tur rumah contoh Peony.',
    image:'cluster/gardenville/eksterior/peony-foto-unit-horizontal',alt:'Rumah contoh Peony',
    links:[unit('gardenville','peony-c'),{label:'Tur Peony di YouTube',href:'https://www.youtube.com/watch?v=5fAedBPFfLM'},
      {label:'Rekaman open house di YouTube',href:'https://www.youtube.com/watch?v=K50ZyDiiFu4'}],
  },
  'blossomville-townhouse': {
    label:'Blossomville Townhouse', title:'Dari proyek ke', accent:'rumah.',
    intro:'Lihat dokumentasi pembangunan Blossomville, lalu bandingkan kedua denah Rosella dengan rumah dua lantai lainnya.',
    image:cluster('blossomville-townhouse').gallery[3],alt:'Jalan lingkungan Blossomville',video:true,
    links:[{label:'Proses pembangunan di YouTube',href:'https://www.youtube.com/watch?v=t_GsEZBDCZE'},compare],
  },
  'grand-sommerville': {
    label:'Interior Alpine', title:'Meja makan di', accent:'tepi taman.',
    intro:'Perhatikan jarak meja makan dari pintu taman. Sisakan ruang untuk menarik kursi saat pintu terbuka.',
    image:cluster('grand-sommerville').gallery[1],alt:'Ruang makan Alpine yang menghadap taman',
    links:[{label:'Lihat lagi denah Alpine',href:'#tipe-alpine'},{label:'Ide penataan interior',href:articleUrl(picks.interior)}],
  },
  sherwood: {
    label:'Di luar rumah', title:'Jalan sore di', accent:'Sherwood.',
    intro:'Setelah melihat Rosemary Garden, ajak anak mampir ke taman bermain dan lihat alat olahraga di tepi jalan setapak.',
    image:cluster('sherwood').gallery[4],alt:'Area bermain anak di Sherwood',
    links:[{label:'Taman di sekitar rumah',href:'/pengelolaan/ruang-hijau/'},{label:'Tempat olahraga',href:'/pengelolaan/olahraga/'}],
  },
  'pinewood-soho': {
    label:'Survei tempat usaha', title:'Dari jalan ke', accent:'ruang pamer.',
    intro:'Coba ikuti jalur pelanggan dari tempat parkir. Lihat di mana etalase bisa dipasang tanpa menghalangi pintu dan tangga.',
    image:cluster('pinewood-soho').gallery[1],alt:'Jalur masuk ke Pinewood S.O.H.O',
    links:[{label:'Catatan saat survei',href:'/komersial/#survei'},{label:'Akses dari gerbang tol',href:'/pengelolaan/akses-tol/'}],
  },
  tradepoint: {
    label:'Pilihan ruang usaha', title:'Kenali', accent:'Pinewood S.O.H.O.',
    intro:'Ingin punya ruang pamer sekaligus tempat tinggal? Di Pinewood S.O.H.O, ruang usaha berada di bawah dan dua kamar tidur di atas.',
    image:cluster('pinewood-soho').hero,alt:'Deretan Pinewood S.O.H.O',
    links:[{label:'Lihat denah S.O.H.O',href:'/cluster/pinewood-soho/#tipe'},{label:'Akses dan parkir',href:'/cluster/pinewood-soho/#galeri'}],
  },
  'pinewood-redwood': {
    label:'Pilihan rumah lain', title:'Seukuran', accent:'Magnolia.',
    intro:'Luas bangunan Magnolia 131 m². Dengan selisih 2 m², Rosella A di Blossomville punya empat kamar dan dua tempat parkir.',
    image:cluster('blossomville-townhouse').hero,alt:'Tampak depan Rosella A',
    links:[unit('blossomville-townhouse','rosella-a'),compare],
  },
  sommerville: {
    label:'Pilihan rumah lain', title:'Dua kamar,', accent:'satu lantai.',
    intro:'Seperti Orchid, Aster menempatkan dua kamar tidur di lantai yang sama. Luas bangunannya 42 m² dengan tanah 72 m².',
    image:'cluster/gardenville/eksterior/aster-foto-unit-depan',alt:'Teras rumah Aster',
    links:[unit('gardenville','aster'),compare],
  },
  springville: {
    label:'Pilihan rumah lain', title:'Tetap dua', accent:'kamar tidur.',
    intro:'Jika Anda menyukai Ebony atau Acacia, lihat juga Aster dan Camellia. Keduanya berdiri di lahan 72 m², dengan jumlah lantai yang berbeda.',
    image:'cluster/gardenville/eksterior/camellia-render-view-01-versi-02',alt:'Tampak depan Camellia',
    links:[unit('gardenville','aster'),unit('gardenville','camellia'),compare],
  },
};

type Stop = [title:string,accent:string,intro:string,image:string,alt:string,link:string,href:string];
const stops:Record<string,Stop> = {
  'akses-tol':['Setelah keluar','tol.','Cocokkan posisi gerbang tol dengan klaster tujuan. Untuk bertemu tim pemasaran, arahkan perjalanan ke kantor di TKI III.','cluster/gardenville/fasilitas/gerbang-gardenville','Gerbang Gardenville','Lokasi kantor','/kontak/#lokasi'],
  'ruang-hijau':['Istirahat di','gazebo.','Setelah anak selesai bermain, mampir ke gazebo di taman Gardenville. Lihat juga jalan di sekitar taman sebelum berkunjung.','cluster/gardenville/fasilitas/gazebo-taman','Gazebo di Gardenville','Keliling Gardenville','/cluster/gardenville/#galeri'],
  olahraga:['Sesudah','berenang.','Rencanakan tempat makan bersama keluarga setelah dari kolam renang. Pilih kafe atau restoran di sekitar kawasan.','fasilitas/kuliner/kuliner-dan-cafe','Pilihan kuliner di kawasan','Temukan tempat makan','/pengelolaan/kuliner/'],
  'kesehatan-pendidikan':['Rute antar','jemput.','Saat survei rumah, coba rute dari klaster ke sekolah pada jam berangkat. Perhatikan titik putar balik dan tempat menurunkan anak.','cluster/sherwood/eksterior/rosemary-foto-kawasan-horizontal','Jalan lingkungan Sherwood','Cek lingkungan klaster','/hunian/#lingkungan'],
  kuliner:['Mampir untuk','belanja.','Sekalian belanja bahan makanan setelah makan siang? Lihat letak Borma dan Griya sebelum menentukan rute pulang.','fasilitas/pusat-perbelanjaan/supermarket','Pusat belanja di sekitar TKI','Cari supermarket','/pengelolaan/kebutuhan-harian/'],
  'kebutuhan-harian':['Setelah','belanja.','Pisahkan sisa bahan makanan dan kemasan sejak di dapur. Simak cara warga Margaasih memilah sampah di rumah.','berita/pengelolaan-sampah/kegiatan-warga-01','Kegiatan pengelolaan sampah warga','Baca cerita warga',articleUrl(picks.waste)],
};
export function facilityGuide(slug:string):Guide {
  const [title,accent,intro,image,alt,label,href] = stops[slug];
  return {title,accent,intro,image,alt,label:'Di sekitar kawasan',links:[{label,href},{label:'Daftar fasilitas',href:'/pengelolaan/#fasilitas'}]};
}

const actions:Record<string,[string,string,string,string,string]> = {
  [picks.cables.slug]:['Di sepanjang','jalan.','Lihat jalan dan taman di dalam klaster Sherwood.','Jelajahi Sherwood','/cluster/sherwood/#galeri'],
  [picks.neighborhood.slug]:['Sekitar','rumah.','Cari taman, tempat belanja, dan sekolah di sekitar Taman Kopo Indah.','Lihat fasilitas','/pengelolaan/#fasilitas'],
  [picks.festival.slug]:['Rute ke','Margaasih.','Lihat akses ke kawasan lewat Gerbang Tol Margaasih Timur.','Lihat akses tol','/pengelolaan/akses-tol/'],
  [picks.waste.slug]:['Sampah belum','diangkut?','Catat blok rumah dan waktu kejadian untuk diteruskan ke kantor.','Buka draf laporan','/pengelolaan/#panduan'],
  [picks.ownership.slug]:['Sebelum','bertemu.','Tulis pertanyaan tentang dokumen rumah agar tim dapat menyiapkannya sebelum kunjungan.','Tulis pertanyaan','/kontak/#tulis-pesan'],
  [picks.flexible.slug]:['Sudut','kerja.','Lihat cara menempatkan meja kerja di kamar tidur Gardenville.','Lihat galeri','/cluster/gardenville/#galeri'],
  [picks.interior.slug]:['Dari ruang','ke ruang.','Cari ide penataan ruang makan, ruang keluarga, dan kamar utama di rumah contoh.','Jelajahi interior','/hunian/#interior'],
  [picks.survey.slug]:['Langkah','berikutnya.','Coba rute ke taman dan tempat olahraga ketika berkeliling klaster.','Keliling kompleks','/hunian/#lingkungan'],
  [picks.upkeep.slug]:['Merawat','lingkungan.','Jika ada lampu jalan mati atau fasilitas taman rusak, sampaikan lokasinya ke pengelola.','Lapor ke pengelola','/pengelolaan/#panduan'],
  [picks.choices.slug]:['Dua pilihan','rumah.','Bandingkan luas, kamar tidur, dan jumlah lantai dua tipe sekaligus.','Bandingkan tipe','/hunian/#panduan'],
  [picks.rent.slug]:['Hitung kebutuhan','ruang.','Mulai dari jumlah kamar dan luas bangunan yang Anda perlukan.','Cari tipe rumah','/hunian/#daftar-unit'],
  [picks.renovation.slug]:['Mulai dari','denah.','Cek letak tangga, kamar mandi, dan pintu sebelum mengukur ruang yang akan diubah.','Lihat denah rumah','/hunian/#daftar-unit'],
};
const illustrations:Record<string,[string,string]> = {
  [picks.cables.slug]:['cluster/sherwood/eksterior/rosemary-render-view-01-versi-background','Fasad Rosemary Garden di Sherwood'],
  [picks.neighborhood.slug]:['cluster/pinewood-redwood/eksterior/kawasan-foto-versi-02','Lingkungan Pinewood dan Redwood'],
  [picks.festival.slug]:['fasilitas/akses-tol/gerbang-tol-margaasih-timur','Gerbang Tol Margaasih Timur'],
  [picks.waste.slug]:['berita/pengelolaan-sampah/kegiatan-warga-02','Kegiatan pengelolaan sampah warga'],
  [picks.ownership.slug]:['beranda/galeri-kegiatan/konsultasi-pengunjung','Pengunjung berkonsultasi dengan tim pemasaran'],
  [picks.flexible.slug]:[cluster('gardenville').gallery[5],'Meja kerja di Gardenville'],
  [picks.interior.slug]:[cluster('grand-sommerville').gallery[2],'Ruang keluarga di Grand Sommerville'],
  [picks.survey.slug]:['fasilitas/taman-bermain/taman-bermain-dari-background','Area bermain anak'],
  [picks.upkeep.slug]:['cluster/gardenville/fasilitas/kawasan-taman','Taman di Gardenville'],
  [picks.choices.slug]:['cluster/sherwood/eksterior/rosemary-render-view-02-versi-01','Rumah Rosemary Garden'],
  [picks.rent.slug]:['cluster/grand-sommerville/eksterior/alpine-render-versi-01','Fasad rumah Alpine'],
  [picks.renovation.slug]:['cluster/gardenville/interior/area-tangga','Tangga di rumah Gardenville'],
};
export function articleGuide(article:Article,url:string):Guide {
  const [title,accent,intro,label,href] = actions[article.slug];
  const [image,alt] = illustrations[article.slug];
  return {
    label:'Setelah membaca',title,accent,intro,image,alt,
    links:[{label,href},{label:'Bagikan artikel lewat WhatsApp',href:'https://wa.me/?text='+encodeURIComponent(article.title+'\n'+url)}],
  };
}
