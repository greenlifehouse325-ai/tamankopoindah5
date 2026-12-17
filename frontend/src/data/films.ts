import { photo } from '../data/estate';
export const films = {
  gardenville: {
    title:'Di dalam', accent:'Gardenville.', duration:'00:10',
    intro:'Dari meja makan ke kamar tidur, lihat bagaimana sudut belajar ditempatkan di antara rak buku.',
    poster:'/media/gardenville.webp', backdrop:'cluster/gardenville/interior/area-baca',
    link:'Lihat denah Edelweiss', href:'/cluster/gardenville/#tipe-edelweiss',
  },
  sommerville: {
    title:'Sommerville', accent:'dari atas.', duration:'00:15',
    intro:'Lihat susunan rumah dan jalan di dalam klaster dari sudut pandang udara.',
    poster:photo('cluster/sommerville/eksterior/kawasan-sommerville'),
    backdrop:'cluster/sommerville/eksterior/orchid-foto-unit',
    link:'Lihat tipe Orchid', href:'/cluster/sommerville/#tipe-orchid',
  },
  tradepoint: {
    title:'Serah terima', accent:'Tradepoint.', duration:'00:17',
    intro:'Ikuti pemilik saat memeriksa unit bersama tim TKI, menandatangani dokumen, dan menerima kunci.',
    poster:'/media/tradepoint.webp', backdrop:'cluster/tradepoint/eksterior/unit-tradepoint-foto-depan',
    link:'Lihat pilihan unit', href:'/cluster/tradepoint/#tipe',
  },
  'rumah-contoh': {
    title:'Sehari di', accent:'rumah contoh.', duration:'00:26',
    intro:'Dari ruang duduk sampai sudut baca di bawah tangga, lihat cara sebuah keluarga memakai ruang di rumah dua lantai.',
    poster:'/media/rumah-contoh.webp',backdrop:'',
    link:'Jelajahi interior rumah', href:'/hunian/#interior',
  },
};
