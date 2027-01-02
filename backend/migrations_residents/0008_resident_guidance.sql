-- Published in-app instructions only. No owner-specific balances or receipts.
UPDATE residents.assistant_knowledge SET
 content='Buka Notifikasi lalu Preferensi notifikasi, atau pilih Preferensi notifikasi di Akun. Izin dan koneksi perangkat ditampilkan di atas. Tekan Buka pengaturan bila izin ditolak. Aktifkan kategori yang ingin diterima.',
 updated_at=now() WHERE slug='notifikasi';
INSERT INTO residents.assistant_knowledge(slug,heading,content,keywords,published) VALUES
('nota-pdf','Bukti pembayaran PDF','Di Keuangan buka Riwayat bayar lalu pilih transaksi lunas. Lihat bukti, unduh PDF atau bagikan melalui ponsel. Di chat, sebutkan jenis tagihan dan bulan atau minta nota pembayaran terakhir. Hanya aplikasi yang dapat mengambil bukti akun aktif. Bukti simulasi tidak berlaku untuk pembayaran resmi.','nota kuitansi kwitansi struk unduh bukti transaksi lunas pdf riwayat pembayaran',true),
('foto-profil','Foto profil','Buka foto profil di Akun, pilih foto dan sesuaikan potongannya di pratinjau. Ketuk Simpan foto untuk menerapkan perubahan pada perangkat ini.','avatar gambar profil ganti ubah pratinjau foto',true),
('asisten','Riwayat dan mode chat','Buka ikon riwayat di asisten untuk melihat percakapan pada perangkat ini. Ketuk tanda tambah untuk mengatur model, mode berpikir, pencarian web, atau memilih foto dan PDF. Jangan membagikan OTP atau sandi.','chat asisten ai berpikir lampiran history obrolan riwayat model',true)
ON CONFLICT (slug) DO UPDATE SET heading=excluded.heading, content=excluded.content, keywords=excluded.keywords, published=true,updated_at=now();
