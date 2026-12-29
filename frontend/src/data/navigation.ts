import { whatsapp } from './estate';
import { onCatalogChange } from './source';

export const navigation = [
  { title: 'Beranda', href: '/' },
  { title: 'Hunian', href: '/hunian/' },
  { title: 'Komersial', href: '/komersial/' },
  { title: 'Pengelolaan', href: '/pengelolaan/' },
  { title: 'Berita', href: '/berita/' },
  { title: 'Kontak', href: '/kontak/' },
];

export let booking = whatsapp('saya ingin menjadwalkan kunjungan ke Taman Kopo Indah.');

onCatalogChange(() => {
  booking = whatsapp('saya ingin menjadwalkan kunjungan ke Taman Kopo Indah.');
});
