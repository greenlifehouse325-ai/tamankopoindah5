const hero = (page: string, alt: string) => ({
  image: `/heroes/${page}.1920.webp`,
  imageSet: `/heroes/${page}.960.webp 960w, /heroes/${page}.1920.webp 1920w`,
  sizes: '100vw',
  alt,
  overlay: true,
});

export const heroAssets = {
  beranda: hero('beranda', 'Rumah dua lantai di Gardenville dengan langit biru berawan'),
  hunian: hero('hunian', 'Rumah tipe Rosella di Blossomville Townhouse'),
  komersial: hero('komersial', 'Deretan ruang usaha Pinewood S.O.H.O'),
  pengelolaan: hero('pengelolaan', 'Taman dan ruang terbuka Taman Kopo Indah'),
  berita: hero('berita', 'Pertunjukan barongsai saat Cap Go Meh di Taman Kopo Indah'),
  kontak: hero('kontak', 'Gerbang Gardenville di Taman Kopo Indah'),
};
