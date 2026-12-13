/**
 * Domain Koperasi TWOSRA.
 *
 * File ini adalah sumber tunggal untuk istilah, status, batas nilai, dan label
 * yang dipakai bersama oleh backend (Worker) dan frontend (React).
 * Jangan mendefinisikan ulang daftar status atau batas nilai di tempat lain.
 */

// ---------------------------------------------------------------------------
// Status pesanan
// ---------------------------------------------------------------------------

/**
 * Siklus hidup pesanan:
 *
 *   MENUNGGU_PEMBAYARAN ──upload bukti──> MENUNGGU_VERIFIKASI
 *          │                                     │
 *          │                            ┌────────┴────────┐
 *          │                       DIBAYAR            DITOLAK
 *          │                                              │
 *          │                                    (upload ulang bukti)
 *          │                                              │
 *          │                                     MENUNGGU_VERIFIKASI
 *          ├──cancel──> DIBATALKAN
 *          └──lewat expires_at──> KEDALUWARSA
 */
export const ORDER_STATUSES = [
	'MENUNGGU_PEMBAYARAN',
	'MENUNGGU_VERIFIKASI',
	'DIBAYAR',
	'DITOLAK',
	'KEDALUWARSA',
	'DIBATALKAN'
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type StatusTone = 'neutral' | 'warning' | 'info' | 'success' | 'danger';

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: StatusTone; hint: string }> = {
	MENUNGGU_PEMBAYARAN: {
		label: 'Menunggu pembayaran',
		tone: 'warning',
		hint: 'Belum ada bukti pembayaran yang diunggah.'
	},
	MENUNGGU_VERIFIKASI: {
		label: 'Menunggu verifikasi',
		tone: 'info',
		hint: 'Bukti pembayaran sudah diunggah dan sedang dicek admin.'
	},
	DIBAYAR: {
		label: 'Pembayaran diterima',
		tone: 'success',
		hint: 'Admin sudah memverifikasi pembayaran.'
	},
	DITOLAK: {
		label: 'Pembayaran ditolak',
		tone: 'danger',
		hint: 'Bukti pembayaran belum sesuai. Silakan unggah ulang.'
	},
	KEDALUWARSA: {
		label: 'Kedaluwarsa',
		tone: 'neutral',
		hint: 'Batas waktu pembayaran habis dan stok sudah dilepas.'
	},
	DIBATALKAN: {
		label: 'Dibatalkan',
		tone: 'neutral',
		hint: 'Pesanan dibatalkan sebelum dibayar.'
	}
};

/**
 * Status yang masih menahan stok (reservasi `RESERVED` belum dilepas).
 * `DITOLAK` ikut di sini: reservasinya tetap ditahan sampai `expires_at` agar siswa
 * bisa mengunggah ulang bukti (lihat D-007). Partial unique index pada
 * `orders.total_amount` hanya mencakup dua status pertama; alokasi kode unik
 * memakai query aplikasi yang juga menghitung `DITOLAK`.
 */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = [
	'MENUNGGU_PEMBAYARAN',
	'MENUNGGU_VERIFIKASI',
	'DITOLAK'
];

/** Status yang dihitung sebagai penjualan (masuk statistik pendapatan). */
export const PAID_ORDER_STATUSES: readonly OrderStatus[] = ['DIBAYAR'];

// ---------------------------------------------------------------------------
// Status pengambilan barang
// ---------------------------------------------------------------------------

export const PICKUP_STATUSES = ['BELUM_DIAMBIL', 'SUDAH_DIAMBIL'] as const;
export type PickupStatus = (typeof PICKUP_STATUSES)[number];

export const PICKUP_STATUS_META: Record<PickupStatus, { label: string; tone: StatusTone }> = {
	BELUM_DIAMBIL: { label: 'Belum diambil', tone: 'warning' },
	SUDAH_DIAMBIL: { label: 'Sudah diambil', tone: 'success' }
};

// ---------------------------------------------------------------------------
// Status reservasi stok
// ---------------------------------------------------------------------------

export const RESERVATION_STATUSES = ['RESERVED', 'RELEASED', 'CONSUMED'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

// ---------------------------------------------------------------------------
// Status verifikasi bukti bayar (audit trail)
// ---------------------------------------------------------------------------

export const REVIEW_ACTIONS = ['APPROVE', 'REJECT'] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

// ---------------------------------------------------------------------------
// Identitas sekolah
// ---------------------------------------------------------------------------

export const CLASS_LEVELS = ['X', 'XI', 'XII'] as const;
export const CLASS_DEPARTMENTS = ['TP', 'TKR', 'TKP', 'DPIB', 'TITL', 'TKJ'] as const;

export const CUSTOMER_CLASSES = [
	'X TP',
	'X TKR',
	'X TKP',
	'X DPIB',
	'X TITL',
	'X TKJ',
	'XI TP',
	'XI TKR',
	'XI TKP',
	'XI DPIB',
	'XI TITL',
	'XI TKJ',
	'XII TP',
	'XII TKR',
	'XII TKP',
	'XII DPIB',
	'XII TITL',
	'XII TKJ'
] as const;

export type CustomerClass = (typeof CUSTOMER_CLASSES)[number];

// ---------------------------------------------------------------------------
// Slot pengambilan
// ---------------------------------------------------------------------------

export const PICKUP_SLOT_IDS = ['ISTIRAHAT_1', 'ISTIRAHAT_2', 'SEPULANG_SEKOLAH'] as const;
export type PickupSlotId = (typeof PICKUP_SLOT_IDS)[number];

export const PICKUP_SLOTS: readonly { id: PickupSlotId; label: string; time: string }[] = [
	{ id: 'ISTIRAHAT_1', label: 'Istirahat 1', time: '09:30 – 09:45' },
	{ id: 'ISTIRAHAT_2', label: 'Istirahat 2', time: '12:00 – 12:15' },
	{ id: 'SEPULANG_SEKOLAH', label: 'Sepulang sekolah', time: '15:00 – 15:30' }
];

export function getPickupSlot(slotId: string): { id: PickupSlotId; label: string; time: string } | null {
	return PICKUP_SLOTS.find((slot) => slot.id === slotId) ?? null;
}

// ---------------------------------------------------------------------------
// Batas nilai & aturan bisnis
// ---------------------------------------------------------------------------

export const LIMITS = {
	/** Total minimum pesanan (sebelum kode unik). */
	MIN_ORDER_TOTAL: 1000,
	/** Maksimum jenis produk berbeda dalam satu pesanan. */
	MAX_DISTINCT_ITEMS: 5,
	/** Maksimum kuantitas per jenis produk. */
	MAX_QUANTITY_PER_ITEM: 20,
	/** Panjang maksimum nama pemesan. */
	MAX_CUSTOMER_NAME: 40,
	/** Panjang maksimum nama produk. */
	MAX_PRODUCT_NAME: 60,
	/** Panjang maksimum kategori produk. */
	MAX_PRODUCT_CATEGORY: 40,
	/** Panjang maksimum kode produk. */
	MAX_PRODUCT_CODE: 20,
	/** Harga satuan maksimum yang masuk akal untuk koperasi sekolah. */
	MAX_PRODUCT_PRICE: 100_000_000,
	/** Stok fisik maksimum per produk. */
	MAX_PRODUCT_STOCK: 100_000,
	/** Ukuran maksimum foto bukti pembayaran. */
	PROOF_MAX_BYTES: 3 * 1024 * 1024,
	/** Ukuran maksimum gambar produk. */
	PRODUCT_IMAGE_MAX_BYTES: 3 * 1024 * 1024,
	/** Ukuran maksimum foto QRIS merchant. */
	QRIS_IMAGE_MAX_BYTES: 1024 * 1024,
	/** Panjang minimum password admin. */
	PASSWORD_MIN_LENGTH: 10,
	/** Menit masa berlaku pesanan sejak dibuat (untuk membayar + unggah bukti). */
	ORDER_TTL_MINUTES: 120,
	/** Rentang kode unik nominal. */
	UNIQUE_CODE_MIN: 1,
	UNIQUE_CODE_MAX: 99,
	/** Hari ke depan maksimum untuk jadwal pengambilan. */
	PICKUP_MAX_DAYS_AHEAD: 7,
	/** Panjang maksimum catatan toko. */
	MAX_STORE_NOTE: 160,
	/** Panjang maksimum alasan penolakan admin. */
	MAX_REJECTION_REASON: 200,
	/** Panjang maksimum catatan verifikasi admin. */
	MAX_REVIEW_NOTE: 300,
	/** Pagination daftar pesanan admin. */
	PAGE_SIZE_DEFAULT: 20,
	PAGE_SIZE_MAX: 100
} as const;

/** MIME yang diterima untuk foto bukti bayar. */
export const PROOF_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ProofMimeType = (typeof PROOF_MIME_TYPES)[number];

/** MIME yang diterima untuk gambar produk & foto QRIS. */
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Ekstensi file untuk tiap MIME. */
export const MIME_EXTENSIONS: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
};

/** Kategori produk bawaan (admin tetap boleh menambah kategori lain). */
export const DEFAULT_CATEGORIES = [
	'Alat Tulis',
	'Buku',
	'Seragam',
	'Makanan',
	'Minuman',
	'Perlengkapan'
] as const;

/**
 * Konfigurasi QRIS.
 * `qris_payload` = string QRIS statis milik merchant koperasi. Sistem mengubahnya
 * menjadi dinamis (nominal terisi otomatis) dengan menambahkan kode unik.
 */
export const QRIS_LIMITS = {
	MIN_PAYLOAD_LENGTH: 20,
	MAX_PAYLOAD_LENGTH: 1024
} as const;

/** Prefix kode unik yang ditampilkan ke siswa. */
export const UNIQUE_CODE_LABEL = 'Kode unik';

/** Format ID pesanan: ORD-YYYYMMDD-XXXXXX */
export const ORDER_ID_PATTERN = /^ORD-\d{8}-[A-Z0-9]{6}$/;

/**
 * Nama merek koperasi.
 * Bukan env var (lihat D-023): `GET /api/store` mengirim nilai ini sebagai `app_name`
 * agar kontrak tetap stabil, dan UI memakai merek yang sama.
 */
export const APP_NAME = 'Koperasi TWOSRA';

/** Format jam 24 jam `HH:MM` untuk jam operasional yang bisa diatur admin. */
export const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Jam operasional bawaan (WIB) bila admin belum mengubahnya. */
export const DEFAULT_OPERATING_HOURS = { open: '07:00', close: '15:30' } as const;
