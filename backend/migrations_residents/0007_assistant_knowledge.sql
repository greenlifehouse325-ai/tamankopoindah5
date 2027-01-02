-- Reviewed, non-personal resident help only. No profile data or chat transcripts.
CREATE TABLE residents.assistant_knowledge (
 slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9-]{1,64}$'),
 heading text NOT NULL CHECK (char_length(heading) BETWEEN 1 AND 120),
 content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 1200),
 keywords text NOT NULL DEFAULT '',
 published boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 terms tsvector GENERATED ALWAYS AS (
   setweight(to_tsvector('simple',heading || ' ' || keywords),'A') ||
   setweight(to_tsvector('simple',content),'B')
 ) STORED
);
CREATE INDEX knowledge_terms_idx ON residents.assistant_knowledge USING gin(terms) WHERE published;
ALTER TABLE residents.assistant_knowledge ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON residents.assistant_knowledge FROM PUBLIC,anon,authenticated;
GRANT SELECT ON residents.assistant_knowledge TO tki_resident_app;
CREATE POLICY published_resident_help ON residents.assistant_knowledge FOR SELECT TO tki_resident_app USING(published);
INSERT INTO residents.assistant_knowledge(slug,heading,content,keywords,published) VALUES
('login','Masuk dan verifikasi akun','Daftar dengan email, konfirmasikan kode dari email, lalu tunggu persetujuan admin. Persetujuan akun dan verifikasi unit merupakan langkah terpisah. Jangan membagikan kode atau kata sandi kepada siapa pun.','otp daftar verifikasi login email masuk ditolak pendaftaran',true),
('pemulihan','Lupa kata sandi','Dari layar Masuk pilih Lupa kata sandi. Masukkan email terdaftar, lalu kode pemulihan dari email tersebut. Buat sandi baru setelah kode diterima. Jika belum ada email, periksa spam dan tunggu hitung mundur kirim ulang.','reset lupa password pemulihan pulihkan akun',true),
('unit','Verifikasi unit','Buka Unit saya. Periksa klaster, blok dan nomor rumah sebelum mengirim permohonan. Pengelola memeriksa kecocokan data unit dan relasi penghuni.','hunian rumah blok verifikasi klaim pemilik penyewa',true),
('ipl','Tagihan IPL dan bukti','Buka Keuangan untuk melihat tagihan IPL dan riwayat pembayaran. Jika ada label simulasi, QRIS, rekening virtual dan bukti hanya untuk latihan. Jangan melakukan transfer melalui data simulasi. Untuk nominal resmi hubungi pengelola.','tagihan iuran ipl bayar bukti riwayat qris lunas cicilan',true),
('notifikasi','Preferensi notifikasi','Buka ikon lonceng lalu Preferensi notifikasi. Izinkan notifikasi di sistem operasi dan pilih kategori. Gunakan Kirim uji untuk memeriksa pengiriman.','push hp android izin pesan notifikasi',true),
('kontak','Kontak dan kanal darurat','Gunakan pencarian di navigasi bawah untuk menemukan Kontak TKI atau Kanal darurat. Hubungi petugas resmi jika memerlukan bantuan langsung. Asisten tidak dapat menghubungi petugas untuk Anda.','kontak darurat satpam telepon kantor whatsapp',true),
('privasi','Data akun','Di Akun buka Unduh data saya untuk menyimpan salinan data. Gunakan Hapus akun untuk mengajukan penghapusan. Jangan mengirim data pribadi di percakapan asisten.','privasi ekspor data unduh hapus akun',true);
