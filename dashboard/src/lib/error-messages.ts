import type { AssetKind } from './types';

export const MAX_UPLOAD_BYTES_DEFAULT = 250 * 1024 * 1024;

export interface AssetFormatMeta {
  label: string;
  acceptedText: string;
  acceptAttr: string;
  allowedMimes: string[];
  allowedExts: string[];
  exampleTip: string;
}

export const ASSET_FORMAT_META: Record<AssetKind, AssetFormatMeta> = {
  image: {
    label: 'Foto / Galeri',
    acceptedText: 'JPG, PNG, WebP, atau AVIF',
    acceptAttr: '.jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif',
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    allowedExts: ['.jpg', '.jpeg', '.png', '.webp', '.avif'],
    exampleTip: 'Gunakan WebP atau JPG agar halaman cepat dibuka pengunjung.',
  },
  hero: {
    label: 'Banner Hero',
    acceptedText: 'JPG, PNG, WebP, atau AVIF',
    acceptAttr: '.jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif',
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    allowedExts: ['.jpg', '.jpeg', '.png', '.webp', '.avif'],
    exampleTip: 'Gunakan foto lanskap beresolusi tinggi (misalnya lebar 1920 px).',
  },
  floorplan: {
    label: 'Denah Unit',
    acceptedText: 'JPG, PNG, WebP, atau AVIF',
    acceptAttr: '.jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif',
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    allowedExts: ['.jpg', '.jpeg', '.png', '.webp', '.avif'],
    exampleTip: 'Jika denah masih berbentuk PDF, ubah dulu menjadi gambar PNG atau WebP.',
  },
  pdf: {
    label: 'Brosur PDF',
    acceptedText: 'PDF (.pdf)',
    acceptAttr: '.pdf,application/pdf',
    allowedMimes: ['application/pdf'],
    allowedExts: ['.pdf'],
    exampleTip: 'Dokumen Word (.docx/.doc) atau Canva harus diekspor ke PDF terlebih dahulu.',
  },
  video: {
    label: 'Video',
    acceptedText: 'MP4, WebM, atau MOV',
    acceptAttr: '.mp4,.webm,.mov,video/mp4,video/webm,video/quicktime',
    allowedMimes: ['video/mp4', 'video/webm', 'video/quicktime'],
    allowedExts: ['.mp4', '.webm', '.mov'],
    exampleTip: 'Disarankan MP4 (H.264) agar lancar diputar di semua ponsel dan browser.',
  },
  model3d_mesh: {
    label: 'Mesh 3D',
    acceptedText: 'File .bin, .glb, atau .gltf',
    acceptAttr: '.bin,.glb,.gltf,application/octet-stream,model/gltf-binary,model/gltf+json',
    allowedMimes: ['application/octet-stream', 'model/gltf-binary', 'model/gltf+json'],
    allowedExts: ['.bin', '.glb', '.gltf'],
    exampleTip: 'File model 3D hasil ekspor khusus tur interaktif website.',
  },
  model3d_packed: {
    label: 'Mesh 3D Ringan',
    acceptedText: 'File .packed.bin atau .gz',
    acceptAttr: '.bin,.gz,application/octet-stream,application/gzip',
    allowedMimes: ['application/octet-stream', 'application/gzip'],
    allowedExts: ['.bin', '.gz'],
    exampleTip: 'Versi terkompresi dari model 3D agar muat lebih cepat di perangkat pengguna.',
  },
  model3d_texture: {
    label: 'Tekstur 3D',
    acceptedText: 'JPG, PNG, WebP, atau AVIF',
    acceptAttr: '.jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif',
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
    allowedExts: ['.jpg', '.jpeg', '.png', '.webp', '.avif'],
    exampleTip: 'Gambar permukaan atau pencahayaan pendukung model 3D.',
  },
  cctv_clip: {
    label: 'Klip Video',
    acceptedText: 'MP4, WebM, atau MOV',
    acceptAttr: '.mp4,.webm,.mov,video/mp4,video/webm,video/quicktime',
    allowedMimes: ['video/mp4', 'video/webm', 'video/quicktime'],
    allowedExts: ['.mp4', '.webm', '.mov'],
    exampleTip: 'Rekaman singkat dalam format MP4, WebM, atau MOV.',
  },
  other: {
    label: 'File Lainnya',
    acceptedText: 'Dokumen/arsip non-skrip yang aman',
    acceptAttr: '',
    allowedMimes: [],
    allowedExts: [],
    exampleTip: 'File web berbahaya seperti HTML, SVG, atau skrip akan ditolak otomatis.',
  },
};

const FRIENDLY_MIME_NAMES: Record<string, string> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word (.docx)',
  'application/msword': 'Word (.doc)',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel (.xlsx)',
  'application/vnd.ms-excel': 'Excel (.xls)',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint (.pptx)',
  'application/vnd.ms-powerpoint': 'PowerPoint (.ppt)',
  'application/rtf': 'dokumen RTF (.rtf)',
  'application/vnd.oasis.opendocument.text': 'dokumen ODT (.odt)',
  'application/zip': 'arsip ZIP (.zip)',
  'application/x-zip-compressed': 'arsip ZIP (.zip)',
  'application/x-rar-compressed': 'arsip RAR (.rar)',
  'application/vnd.rar': 'arsip RAR (.rar)',
  'application/x-7z-compressed': 'arsip 7-Zip (.7z)',
  'application/pdf': 'PDF (.pdf)',
  'application/json': 'file JSON (.json)',
  'application/xml': 'file XML (.xml)',
  'text/xml': 'file XML (.xml)',
  'text/html': 'halaman web HTML (.html)',
  'text/css': 'file CSS (.css)',
  'text/plain': 'dokumen teks (.txt)',
  'text/csv': 'tabel CSV (.csv)',
  'application/javascript': 'skrip JavaScript',
  'text/javascript': 'skrip JavaScript',
  'image/svg+xml': 'gambar vektor SVG (.svg)',
  'image/svg': 'gambar vektor SVG (.svg)',
  'image/gif': 'gambar GIF (.gif)',
  'image/bmp': 'gambar BMP (.bmp)',
  'image/tiff': 'gambar TIFF (.tiff)',
  'image/heic': 'foto HEIC (.heic)',
  'image/heif': 'foto HEIF (.heif)',
  'image/jpeg': 'foto JPG (.jpg)',
  'image/png': 'gambar PNG (.png)',
  'image/webp': 'gambar WebP (.webp)',
  'image/avif': 'gambar AVIF (.avif)',
  'video/mp4': 'video MP4 (.mp4)',
  'video/webm': 'video WebM (.webm)',
  'video/quicktime': 'video MOV (.mov)',
  'video/x-msvideo': 'video AVI (.avi)',
  'video/x-matroska': 'video MKV (.mkv)',
  'audio/mpeg': 'audio MP3 (.mp3)',
  'audio/wav': 'audio WAV (.wav)',
  'application/octet-stream': 'file biner yang tidak dikenali',
};

export function describeMimeFriendly(mime: string): string {
  const clean = mime.split(';')[0].trim().toLowerCase();
  if (!clean) return 'jenis file ini';
  if (FRIENDLY_MIME_NAMES[clean]) return FRIENDLY_MIME_NAMES[clean];
  if (clean.startsWith('image/')) return `gambar (${clean.slice(6).toUpperCase()})`;
  if (clean.startsWith('video/')) return `video (${clean.slice(6).toUpperCase()})`;
  if (clean.startsWith('audio/')) return `audio (${clean.slice(6).toUpperCase()})`;
  if (clean.startsWith('text/')) return `dokumen teks (.${clean.slice(5)})`;
  return 'jenis file yang belum didukung';
}

export function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Validasi awal sebelum file dikirim ke server agar pengguna langsung mendapat pesan yang jelas.
 */
export function validateUploadFileClient(kind: AssetKind, file: File, inferredMime: string): string | null {
  if (file.size <= 0) {
    return 'File ini kosong (tidak berisi data). Silakan pilih file lain.';
  }
  if (file.size > MAX_UPLOAD_BYTES_DEFAULT) {
    return `Ukuran file (${formatMegabytes(file.size)}) melebihi batas maksimal 250 MB. Perkecil ukuran file lalu coba lagi.`;
  }
  const meta = ASSET_FORMAT_META[kind];
  if (!meta || kind === 'other') return null;

  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = meta.allowedExts.some((ext) => lowerName.endsWith(ext));
  const cleanMime = inferredMime.split(';')[0].trim().toLowerCase();
  const hasAllowedMime = meta.allowedMimes.includes(cleanMime);

  if (!hasAllowedMime || (meta.allowedExts.length > 0 && !hasAllowedExt)) {
    const fileDesc = describeMimeFriendly(cleanMime);
    const pdfNote =
      kind === 'pdf' && (lowerName.endsWith('.doc') || lowerName.endsWith('.docx') || cleanMime.includes('word'))
        ? ' Silakan simpan atau ekspor dokumen Word tersebut ke format PDF dulu.'
        : '';
    return `File ${fileDesc} tidak bisa diunggah ke kategori ${meta.label}. Format yang diterima: ${meta.acceptedText}.${pdfNote}`;
  }
  return null;
}

const FIELD_LABEL_MAP: Array<[RegExp, string]> = [
  [/\bexternal_source_url\b/gi, 'tautan sumber berita'],
  [/\boffice_maps_url\b/gi, 'tautan Google Maps kantor'],
  [/\bphoneHref\b/gi, 'nomor telepon'],
  [/\breading_minutes\b/gi, 'estimasi waktu baca'],
  [/\bstart_seconds\b/gi, 'detik mulai video'],
  [/\bvideo_slug\b/gi, 'kode video'],
  [/\bsection_key\b/gi, 'kode bagian halaman'],
  [/\bpage_key\b/gi, 'kode halaman'],
  [/\bsource_path\b/gi, 'alamat halaman asal'],
  [/\bdestination_path\b/gi, 'alamat halaman tujuan'],
  [/\bcluster_slug\b/gi, 'klaster'],
  [/\bunit_slug\b/gi, 'tipe unit'],
  [/\bcctv_clip\b/gi, 'klip video'],
];

/**
 * Mengubah pesan error teknis dari server atau jaringan menjadi bahasa Indonesia yang ramah dan mudah dipahami.
 */
export function toFriendlyErrorMessage(raw: string, status?: number): string {
  const msg = (raw || '').trim();
  const lower = msg.toLowerCase();

  // 1. MIME / format tidak sesuai dengan jenis aset
  const mimeMatch = msg.match(/MIME type '([^']*)' tidak diizinkan untuk jenis aset '([^']*)'/i);
  if (mimeMatch) {
    const rawMime = mimeMatch[1];
    const kindKey = mimeMatch[2] as AssetKind;
    const meta = ASSET_FORMAT_META[kindKey];
    const fileLabel = describeMimeFriendly(rawMime);
    if (meta) {
      const wordHint =
        kindKey === 'pdf' && (rawMime.includes('word') || rawMime.includes('office'))
          ? ' Ubah dulu dokumen tersebut ke PDF sebelum mengunggah.'
          : '';
      return `File ${fileLabel} tidak bisa diunggah ke pilihan ${meta.label}. Gunakan format ${meta.acceptedText}.${wordHint}`;
    }
    return `File ${fileLabel} tidak didukung untuk pilihan ini. Silakan pilih file dengan format yang sesuai.`;
  }

  // 2. Ukuran file melebihi batas (ubah bytes ke MB)
  const sizeMatch = msg.match(/melebihi batas maksimum\s+(\d+)\s*bytes?/i);
  if (sizeMatch) {
    const bytes = Number(sizeMatch[1]);
    const readable = Number.isFinite(bytes) && bytes > 0 ? formatMegabytes(bytes) : '250 MB';
    return `Ukuran file terlalu besar. Batas maksimal yang diperbolehkan adalah ${readable}.`;
  }

  if (lower.includes('0 byte') || lower.includes('file kosong')) {
    return 'File ini kosong (tidak berisi data). Silakan pilih file lain.';
  }
  if (lower.includes('ukuran file di storage tidak sesuai')) {
    return 'File yang diterima server tidak lengkap. Silakan unggah ulang file tersebut.';
  }
  if (lower.includes('file belum selesai diunggah')) {
    return 'Proses unggah belum selesai. Tunggu sebentar atau coba unggah kembali file tersebut.';
  }

  // 3. Validasi isi file (magic bytes / header / format 3D)
  if (lower.includes('bukan dokumen pdf yang valid')) {
    return 'Isi file ini bukan dokumen PDF asli. Pastikan Anda mengunggah file PDF yang valid, bukan file lain yang diganti namanya menjadi .pdf.';
  }
  if (lower.includes('isi file gambar tidak cocok') || lower.includes('mime type')) {
    return 'Isi file gambar tidak cocok atau file rusak. Gunakan file JPG, PNG, WebP, atau AVIF asli.';
  }
  if (lower.includes('isi file video tidak cocok')) {
    return 'Isi file video tidak cocok atau file rusak. Pastikan file berformat MP4, WebM, atau MOV asli.';
  }
  if (lower.includes('gltf') || lower.includes('model 3d .bin') || lower.includes('convex hull') || lower.includes('vertex') || lower.includes('indeks segitiga')) {
    return 'File model 3D tidak sesuai standar atau rusak. Pastikan Anda mengunggah file ekspor 3D yang benar.';
  }
  if (lower.includes('berformat gzip')) {
    return 'File model 3D ringan (.packed.bin) belum terkompresi dengan benar.';
  }

  // 4. Kesalahan jaringan / storage / skema URL
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed')) {
    return 'Koneksi ke server terputus. Periksa koneksi internet Anda lalu coba lagi.';
  }
  if (lower.includes('upload ke storage gagal')) {
    return 'Gagal mengirim file ke penyimpanan. Coba unggah ulang beberapa saat lagi.';
  }
  if (lower.includes('skema url')) {
    return 'Tautan file atau alamat web harus diawali https:// atau http:// yang valid.';
  }
  if (lower.includes('url protocol-relative')) {
    return 'Tautan tidak boleh diawali "//". Gunakan alamat lengkap seperti https://...';
  }
  if (lower.includes('cursor')) {
    return 'Daftar data baru saja diperbarui. Muat ulang halaman untuk melihat urutan terbaru.';
  }

  // 5. Status HTTP umum & keamanan
  if (lower.includes('csrf') || (lower.includes('origin') && status === 403)) {
    return 'Permintaan ditolak demi keamanan browser. Muat ulang halaman ini lalu coba kembali.';
  }
  if (status === 401 || lower.includes('sesi berakhir') || lower.includes('tidak terautentikasi')) {
    return 'Sesi masuk Anda sudah berakhir. Silakan login kembali.';
  }
  if (status === 403 || lower.includes('akses ditolak') || lower.includes('tidak memiliki izin')) {
    return 'Akun Anda belum memiliki izin untuk melakukan tindakan ini.';
  }
  if (status === 404 && !msg) {
    return 'Data yang dicari tidak ditemukan atau sudah dihapus.';
  }
  if (status === 413) {
    return 'Ukuran file atau data terlalu besar untuk dikirim.';
  }
  if (status === 429 || lower.includes('terlalu banyak permintaan')) {
    return 'Terlalu banyak percobaan dalam waktu singkat. Silakan tunggu hingga hitung mundur selesai lalu coba lagi.';
  }
  if (status && status >= 500) {
    return 'Server sedang sibuk atau mengalami gangguan sementara. Silakan coba lagi sebentar lagi.';
  }
  if (lower.includes('permintaan gagal (http') || !msg) {
    return 'Permintaan belum berhasil diproses. Periksa kembali isian Anda lalu coba lagi.';
  }

  // 6. Format JSON / field teknis yang tersisa
  if (lower.includes('array json') || lower.includes('objek json')) {
    return 'Format data daftar yang dimasukkan belum benar. Periksa kembali susunan data lalu simpan ulang.';
  }
  if (lower.includes('mengandung karakter terlarang')) {
    return 'Ada karakter yang tidak diperbolehkan pada isian ini. Hapus simbol khusus lalu coba lagi.';
  }
  if (lower.includes('conflict') || lower.includes('sudah digunakan') || lower.includes('duplicate')) {
    return 'Data ini sudah terdaftar sebelumnya. Gunakan nama atau alamat lain.';
  }

  let cleaned = msg;
  for (const [pattern, replacement] of FIELD_LABEL_MAP) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  cleaned = cleaned.replace(/\s*\(HTTP\s*\d+\)\.?/gi, '');
  return cleaned;
}
