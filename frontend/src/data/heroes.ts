const hero = (page: string, alt: string, focus: number, caption: string) => ({
  image: `/heroes/${page}.1920.webp`,
  imageSet: `/heroes/${page}.960.webp 960w, /heroes/${page}.1920.webp 1920w`,
  sizes: '(max-width: 700px) 230vh, 100vw',
  alt,
  focus,
  caption,
  note: 'Visualisasi AI dari aset asli TKI',
  overlay: true,
});

export const heroAssets = {
  beranda: hero('beranda', 'Visualisasi hunian Gardenville dengan langit biru berawan', 32, 'GARDENVILLE · TAMAN KOPO INDAH V'),
  hunian: hero('hunian', 'Visualisasi Rosella di Blossomville Townhouse berdasarkan aset TKI', 36, 'BLOSSOMVILLE TOWNHOUSE · TAMAN KOPO INDAH'),
  komersial: hero('komersial', 'Visualisasi deretan ruang usaha Pinewood S.O.H.O berdasarkan aset TKI', 50, 'PINEWOOD S.O.H.O · TAMAN KOPO INDAH'),
  pengelolaan: hero('pengelolaan', 'Visualisasi taman dan ruang terbuka kawasan berdasarkan aset TKI', 42, 'TAMAN KAWASAN · TAMAN KOPO INDAH'),
  berita: hero('berita', 'Visualisasi kegiatan barongsai berdasarkan foto Cap Go Meh Taman Kopo Indah', 38, 'KEGIATAN WARGA · TAMAN KOPO INDAH'),
  kontak: hero('kontak', 'Visualisasi gerbang Gardenville berdasarkan foto asli TKI', 58, 'GERBANG GARDENVILLE · TAMAN KOPO INDAH'),
};
