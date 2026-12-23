const hero = (page: string, alt: string) => ({
  image: `/heroes/${page}.1920.webp`,
  imageSet: `/heroes/${page}.960.webp 960w, /heroes/${page}.1920.webp 1920w`,
  sizes: '100vw',
  alt,
});

export const heroAssets = {
  beranda: hero('beranda', 'Panorama Taman Kopo Indah dengan pegunungan Bandung Selatan di kejauhan'),
  hunian: hero('hunian', 'Deretan rumah Elara di Gardenville'),
  komersial: hero('komersial', 'Tampak depan S.O.H.O. Pinewood'),
  pengelolaan: hero('pengelolaan', 'Jalan lingkungan di antara deretan rumah'),
  berita: hero('berita', 'Pemandangan udara Taman Kopo Indah'),
  kontak: hero('kontak', 'Akses jalan menuju Taman Kopo Indah'),
};
