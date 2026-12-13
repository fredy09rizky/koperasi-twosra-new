-- ============================================================================
-- Migration 0003 - hardening audit: index statistik + jam operasional toko
-- ============================================================================
-- Jalankan SETELAH `0001_init.sql` (dan sebelum `0002_seed_dev.sql` untuk lokal,
-- urutan seed tidak wajib). File ini TIDAK mengubah `0001_init.sql` karena
-- perubahan bersifat penambahan (lihat AGENTS.md §7).
--
-- Catatan: `ALTER TABLE ... ADD COLUMN` di D1 tidak punya `IF NOT EXISTS`, jadi
-- jalankan file ini SEKALI per database. Bila kolom sudah ada, statement ALTER
-- akan gagal dan aman untuk dilewati.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Index untuk statistik & ekspor
-- ---------------------------------------------------------------------------
-- Query statistik dan ekspor memfilter `status = 'DIBAYAR'` sekaligus rentang
-- `paid_at`, dan ekspor mengurutkan `paid_at DESC`. Tanpa index ini SQLite
-- memindai seluruh baris DIBAYAR.
CREATE INDEX IF NOT EXISTS idx_orders_status_paid ON orders(status, paid_at);

-- ---------------------------------------------------------------------------
-- 2. Jam operasional koperasi (WIB) - hanya untuk teks tampilan
-- ---------------------------------------------------------------------------
-- Dipakai copy UI ("Senin-Jumat, 07.00-15.30 WIB"). Ini BUKAN pembatas checkout:
-- penutupan pesanan tetap dikendalikan `store_open`, dan slot pengambilan tetap
-- berasal dari `PICKUP_SLOTS` di packages/shared.
ALTER TABLE app_settings ADD COLUMN open_time TEXT DEFAULT '07:00';
ALTER TABLE app_settings ADD COLUMN close_time TEXT DEFAULT '15:30';
