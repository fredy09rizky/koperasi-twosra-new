-- ============================================================================
-- SEED DEVELOPMENT - produk dummy Koperasi TWOSRA v2
-- ============================================================================
-- Jalankan setelah 0001_init.sql:
--   pnpm db:migrate:local
--   pnpm db:seed:local
-- JANGAN dijalankan di database produksi.
-- ============================================================================

INSERT INTO products (code, name, price, category, image_url, stock, created_at, updated_at) VALUES
	('P001', 'Pulpen Standard Hitam', 3000, 'Alat Tulis', NULL, 120, datetime('now'), datetime('now')),
	('P002', 'Pensil 2B', 2500, 'Alat Tulis', NULL, 150, datetime('now'), datetime('now')),
	('P003', 'Penghapus Karet', 2000, 'Alat Tulis', NULL, 90, datetime('now'), datetime('now')),
	('P004', 'Penggaris 30 cm', 4000, 'Alat Tulis', NULL, 60, datetime('now'), datetime('now')),
	('P005', 'Buku Tulis 38 Lembar', 5000, 'Buku', NULL, 200, datetime('now'), datetime('now')),
	('P006', 'Buku Gambar A4', 8000, 'Buku', NULL, 75, datetime('now'), datetime('now')),
	('P007', 'Buku Latihan Soal Matematika', 15000, 'Buku', NULL, 40, datetime('now'), datetime('now')),
	('P008', 'Seragam Olahraga Sekolah', 85000, 'Seragam', NULL, 25, datetime('now'), datetime('now')),
	('P009', 'Kaos Kaki Putih Sekolah', 12000, 'Seragam', NULL, 50, datetime('now'), datetime('now')),
	('P010', 'Badge Lokasi Sekolah', 5000, 'Seragam', NULL, 80, datetime('now'), datetime('now')),
	('P011', 'Roti Isi Ayam', 6000, 'Makanan', NULL, 45, datetime('now'), datetime('now')),
	('P012', 'Nasi Bungkus Ayam Kecap', 15000, 'Makanan', NULL, 30, datetime('now'), datetime('now')),
	('P013', 'Air Mineral 600 ml', 4000, 'Minuman', NULL, 100, datetime('now'), datetime('now')),
	('P014', 'Teh Kotak 200 ml', 5000, 'Minuman', NULL, 70, datetime('now'), datetime('now'));
