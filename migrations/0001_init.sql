-- ============================================================================
-- KOPERASI TWOSRA - Skema D1 (SQLite) versi 2.0
-- ============================================================================
-- Perubahan besar dari versi 1:
--   * Integrasi pembayaran otomatis dihapus total; pembayaran diverifikasi manual admin.
--   * `checkout_sessions` dilebur ke `orders` (pesanan ada sejak checkout).
--   * Status pesanan menjadi state machine verifikasi manual.
--   * Bukti bayar disimpan di R2; metadata & audit trail di D1.
--   * Pembatasan rate limit disimpan di D1 (tanpa Durable Object).
-- ============================================================================

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS rate_limit_windows;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS payment_reviews;
DROP TABLE IF EXISTS stock_reservations;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS app_settings;
DROP TABLE IF EXISTS admin_users;

-- ---------------------------------------------------------------------------
-- 1. ADMIN_USERS - akun admin koperasi
-- ---------------------------------------------------------------------------
CREATE TABLE admin_users (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	username TEXT NOT NULL UNIQUE CHECK (length(trim(username)) > 0),
	password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
	-- Single-session enforcement: login baru mengganti nilai ini dan menendang sesi lama.
	active_session_id TEXT,
	last_login_ip TEXT,
	last_login_device TEXT,
	last_login_at TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_admin_users_active_session ON admin_users(active_session_id);

-- ---------------------------------------------------------------------------
-- 2. APP_SETTINGS - konfigurasi toko & QRIS (satu baris, id = 1)
-- ---------------------------------------------------------------------------
CREATE TABLE app_settings (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	store_open INTEGER NOT NULL DEFAULT 1 CHECK (store_open IN (0, 1)),
	store_note TEXT,
	-- String QRIS statis milik merchant. Sumber QR dinamis per pesanan.
	qris_payload TEXT,
	qris_merchant_name TEXT,
	-- Foto QRIS merchant (kunci R2). Opsional, hanya untuk tampilan.
	qris_image_key TEXT,
	admin_wa_number TEXT,
	updated_at TEXT,
	updated_by TEXT
);

INSERT INTO app_settings (id, store_open, updated_at) VALUES (1, 1, datetime('now'));

-- ---------------------------------------------------------------------------
-- 3. PRODUCTS - katalog barang
-- ---------------------------------------------------------------------------
CREATE TABLE products (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	code TEXT NOT NULL UNIQUE CHECK (length(trim(code)) > 0),
	name TEXT NOT NULL CHECK (length(trim(name)) > 0),
	-- Harga disimpan sebagai integer rupiah penuh (tanpa desimal).
	price INTEGER NOT NULL CHECK (price >= 0),
	category TEXT NOT NULL CHECK (length(trim(category)) > 0),
	image_url TEXT,
	-- Stok fisik. Stok tersedia publik = stock - reservasi aktif.
	stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_name ON products(name);

-- ---------------------------------------------------------------------------
-- 4. ORDERS - pesanan siswa (dibuat saat checkout)
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
	id TEXT PRIMARY KEY CHECK (length(id) > 0),
	-- Token rahasia untuk siswa membuka pesanannya tanpa login.
	lookup_token TEXT NOT NULL UNIQUE,
	verification_token TEXT NOT NULL UNIQUE,

	customer_name TEXT NOT NULL,
	customer_class TEXT NOT NULL,
	wa_number TEXT NOT NULL,
	pickup_date TEXT NOT NULL,
	pickup_slot TEXT NOT NULL,

	subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
	-- Nominal acak 1..99 agar total antar pesanan tidak pernah kembar.
	unique_code INTEGER NOT NULL DEFAULT 0 CHECK (unique_code >= 0 AND unique_code <= 99),
	total_amount INTEGER NOT NULL CHECK (total_amount >= 0),

	status TEXT NOT NULL DEFAULT 'MENUNGGU_PEMBAYARAN'
		CHECK (status IN (
			'MENUNGGU_PEMBAYARAN',
			'MENUNGGU_VERIFIKASI',
			'DIBAYAR',
			'DITOLAK',
			'KEDALUWARSA',
			'DIBATALKAN'
		)),

	-- Snapshot QRIS dinamis yang ditampilkan ke siswa (audit & replay).
	qris_payload TEXT,
	qris_generated_at TEXT,

	-- Bukti pembayaran (R2 object key). Bukti hanya disajikan lewat route ber-otorisasi.
	proof_object_key TEXT,
	proof_content_type TEXT,
	proof_size INTEGER,
	-- SHA-256 isi file: dipakai mendeteksi bukti yang dipakai ulang antar pesanan.
	proof_sha256 TEXT,
	-- Jumlah percobaan unggah bukti (dibatasi agar tidak jadi tempat sampah file).
	proof_attempts INTEGER NOT NULL DEFAULT 0,
	proof_uploaded_at TEXT,

	-- Hasil verifikasi manual admin.
	verified_amount INTEGER,
	rejection_reason TEXT,

	pickup_status TEXT NOT NULL DEFAULT 'BELUM_DIAMBIL'
		CHECK (pickup_status IN ('BELUM_DIAMBIL', 'SUDAH_DIAMBIL')),
	picked_up_at TEXT,

	expires_at TEXT NOT NULL,
	paid_at TEXT,
	reviewed_by TEXT,
	reviewed_at TEXT,

	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_created ON orders(created_at);
CREATE INDEX idx_orders_lookup ON orders(lookup_token);
CREATE INDEX idx_orders_verification ON orders(verification_token);
CREATE INDEX idx_orders_pickup ON orders(pickup_status);
CREATE INDEX idx_orders_status_created ON orders(status, created_at);
CREATE INDEX idx_orders_customer ON orders(customer_name);

-- Kunci anti-tabrakan nominal: dua pesanan aktif tidak boleh punya total yang sama.
-- Ini yang membuat kode unik Rp1..Rp99 benar-benar unik antar pesanan berjalan.
-- Bila insert bentrok, backend mengulang dengan kode unik lain.
CREATE UNIQUE INDEX idx_orders_active_total_unique
	ON orders(total_amount)
	WHERE status IN ('MENUNGGU_PEMBAYARAN', 'MENUNGGU_VERIFIKASI');

CREATE INDEX idx_orders_proof_sha256 ON orders(proof_sha256);

-- ---------------------------------------------------------------------------
-- 5. ORDER_ITEMS - snapshot barang saat pembelian
-- ---------------------------------------------------------------------------
CREATE TABLE order_items (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id TEXT NOT NULL,
	product_id INTEGER,
	product_code TEXT NOT NULL,
	product_name TEXT NOT NULL,
	unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
	quantity INTEGER NOT NULL CHECK (quantity > 0),
	line_total INTEGER NOT NULL CHECK (line_total >= 0),
	FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_code);

-- ---------------------------------------------------------------------------
-- 6. STOCK_RESERVATIONS - stok yang ditahan selama pesanan aktif
-- ---------------------------------------------------------------------------
CREATE TABLE stock_reservations (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id TEXT NOT NULL,
	product_id INTEGER,
	product_code TEXT NOT NULL,
	quantity INTEGER NOT NULL CHECK (quantity > 0),
	status TEXT NOT NULL DEFAULT 'RESERVED'
		CHECK (status IN ('RESERVED', 'RELEASED', 'CONSUMED')),
	expires_at TEXT NOT NULL,
	release_reason TEXT,
	released_at TEXT,
	consumed_at TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX idx_stock_reservations_order_product ON stock_reservations(order_id, product_code);
CREATE INDEX idx_stock_reservations_status_expires ON stock_reservations(status, expires_at);
CREATE INDEX idx_stock_reservations_product_status ON stock_reservations(product_code, status);

-- ---------------------------------------------------------------------------
-- 7. PAYMENT_REVIEWS - jejak audit keputusan admin atas bukti bayar
-- ---------------------------------------------------------------------------
CREATE TABLE payment_reviews (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id TEXT NOT NULL,
	admin_username TEXT NOT NULL,
	action TEXT NOT NULL CHECK (action IN ('APPROVE', 'REJECT')),
	verified_amount INTEGER,
	note TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE INDEX idx_payment_reviews_order ON payment_reviews(order_id, created_at);

-- ---------------------------------------------------------------------------
-- 8. AUDIT_LOGS - aktivitas admin & event keamanan
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	actor TEXT NOT NULL,
	action TEXT NOT NULL,
	target TEXT,
	detail TEXT,
	ip TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);

-- ---------------------------------------------------------------------------
-- 9. RATE_LIMIT_WINDOWS - fixed window limiter lintas isolate
-- ---------------------------------------------------------------------------
CREATE TABLE rate_limit_windows (
	key TEXT PRIMARY KEY,
	count INTEGER NOT NULL DEFAULT 0,
	reset_at INTEGER NOT NULL
);

CREATE INDEX idx_rate_limit_reset ON rate_limit_windows(reset_at);
