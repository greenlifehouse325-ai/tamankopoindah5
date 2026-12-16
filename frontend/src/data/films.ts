import { photo } from '../data/estate';
export const films = {
  sommerville: {
    title:'Sommerville', accent:'dari atas.', duration:'00:15',
    intro:'Lihat susunan rumah dan jalan di dalam klaster dari sudut pandang udara.',
    poster:photo('cluster/sommerville/eksterior/kawasan-sommerville'),
    backdrop:'cluster/sommerville/eksterior/orchid-foto-unit',
    link:'Tanyakan rumah di Sommerville', href:'/kontak/?cluster=sommerville#tulis-pesan',
  },
  tradepoint: {
    title:'Serah terima', accent:'Tradepoint.', duration:'00:17',
    intro:'Ikuti pemilik saat memeriksa unit bersama tim TKI, menandatangani dokumen, dan menerima kunci.',
    poster:'/media/tradepoint.webp', backdrop:'cluster/tradepoint/eksterior/unit-tradepoint-foto-depan',
    link:'Lihat pilihan unit', href:'#daftar-unit',
  },
  'rumah-contoh': {
    title:'Sehari di', accent:'rumah contoh.', duration:'00:26',
    intro:'Dari ruang duduk sampai sudut baca di bawah tangga, lihat cara sebuah keluarga memakai ruang di rumah dua lantai.',
    poster:'/media/rumah-contoh.webp',backdrop:'',
    link:'Jelajahi interior rumah', href:'/hunian/#interior',
  },
};
