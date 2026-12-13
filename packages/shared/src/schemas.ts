import { z } from 'zod';
import {
	CUSTOMER_CLASSES,
	DEFAULT_CATEGORIES,
	LIMITS,
	PICKUP_SLOT_IDS,
	PROOF_MIME_TYPES,
	QRIS_LIMITS,
	TIME_OF_DAY_PATTERN
} from './domain';
import { diffIsoDays, isValidIsoDate, isValidWaNumber, normalizeWaNumber } from './format';

// ---------------------------------------------------------------------------
// Primitive
// ---------------------------------------------------------------------------

const CUSTOMER_NAME_REGEX = /^[\p{L}\p{M}][\p{L}\p{M}\s.'-]*$/u;
const PRODUCT_CODE_REGEX = /^[A-Z0-9][A-Z0-9-]*$/;
const PHONE_REGEX = /^08\d{7,12}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const customerNameSchema = z
	.string()
	.trim()
	.min(2, 'Nama minimal 2 karakter')
	.max(LIMITS.MAX_CUSTOMER_NAME, `Nama maksimal ${LIMITS.MAX_CUSTOMER_NAME} karakter`)
	.regex(CUSTOMER_NAME_REGEX, 'Nama hanya boleh berisi huruf, spasi, titik, apostrof, atau tanda hubung');

export const waNumberSchema = z
	.string()
	.trim()
	.min(8, 'Nomor WhatsApp wajib diisi')
	.max(20, 'Nomor WhatsApp terlalu panjang')
	.transform(normalizeWaNumber)
	.refine((value) => isValidWaNumber(value), 'Nomor WhatsApp tidak valid (contoh: 081234567890)')
	.refine((value) => PHONE_REGEX.test(value), 'Nomor WhatsApp tidak valid (contoh: 081234567890)');

/**
 * Tanggal kalender YYYY-MM-DD.
 * Regex saja tidak cukup: `2026-13-01` atau `2026-02-30` akan menjadi `Invalid Date`
 * di backend (500) atau bergeser ke bulan berikutnya (filter salah).
 */
export const isoDateSchema = z
	.string()
	.trim()
	.regex(ISO_DATE_REGEX, 'Format tanggal harus YYYY-MM-DD')
	.refine(isValidIsoDate, 'Tanggal tidak valid di kalender');

/** Jam 24 jam `HH:MM` (zona WIB) untuk jam operasional toko. */
export const timeOfDaySchema = z
	.string()
	.trim()
	.regex(TIME_OF_DAY_PATTERN, 'Format jam harus HH:MM (contoh: 07:00)');

export const productCodeSchema = z
	.string()
	.trim()
	.toUpperCase()
	.min(1, 'Kode produk wajib diisi')
	.max(LIMITS.MAX_PRODUCT_CODE, `Kode produk maksimal ${LIMITS.MAX_PRODUCT_CODE} karakter`)
	.regex(PRODUCT_CODE_REGEX, 'Kode produk hanya boleh huruf, angka, dan tanda hubung');

export const productNameSchema = z
	.string()
	.trim()
	.min(2, 'Nama produk minimal 2 karakter')
	.max(LIMITS.MAX_PRODUCT_NAME, `Nama produk maksimal ${LIMITS.MAX_PRODUCT_NAME} karakter`);

export const productCategorySchema = z
	.string()
	.trim()
	.min(2, 'Kategori wajib diisi')
	.max(LIMITS.MAX_PRODUCT_CATEGORY, `Kategori maksimal ${LIMITS.MAX_PRODUCT_CATEGORY} karakter`);

export const strongPasswordSchema = z
	.string()
	.min(LIMITS.PASSWORD_MIN_LENGTH, `Password minimal ${LIMITS.PASSWORD_MIN_LENGTH} karakter`)
	.max(200, 'Password terlalu panjang')
	.regex(/[A-Za-z]/, 'Password harus mengandung huruf')
	.regex(/\d/, 'Password harus mengandung angka');

// ---------------------------------------------------------------------------
// Student: buat pesanan
// ---------------------------------------------------------------------------

export const orderItemInputSchema = z.object({
	code: productCodeSchema,
	quantity: z.coerce
		.number()
		.int('Jumlah harus bilangan bulat')
		.min(1, 'Jumlah minimal 1')
		.max(LIMITS.MAX_QUANTITY_PER_ITEM, `Jumlah maksimal ${LIMITS.MAX_QUANTITY_PER_ITEM} per produk`)
});

export const customerInputSchema = z
	.object({
		name: customerNameSchema,
		class: z.enum(CUSTOMER_CLASSES, { message: 'Kelas tidak valid' }),
		wa_number: waNumberSchema,
		pickup_date: isoDateSchema,
		pickup_slot: z.enum(PICKUP_SLOT_IDS, { message: 'Slot pengambilan tidak valid' })
	})
	// Konsisten dengan root `createOrderSchema` yang strict: field asing di dalam
	// `customer` juga ditolak, bukan diabaikan diam-diam.
	.strict();

export const createOrderSchema = z
	.object({
		customer: customerInputSchema,
		items: z
			.array(orderItemInputSchema)
			.min(1, 'Keranjang belanja kosong')
			.max(LIMITS.MAX_DISTINCT_ITEMS, `Maksimal ${LIMITS.MAX_DISTINCT_ITEMS} jenis barang per pesanan`)
	})
	// Field asing (mis. `total` kiriman browser) ditolak, bukan diabaikan.
	.strict()
	.superRefine((value, ctx) => {
		const seen = new Set<string>();
		value.items.forEach((item, index) => {
			if (seen.has(item.code)) {
				ctx.addIssue({
					code: 'custom',
					path: ['items', index, 'code'],
					message: 'Produk duplikat dalam keranjang'
				});
			}
			seen.add(item.code);
		});
	});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type CustomerInput = z.infer<typeof customerInputSchema>;

// ---------------------------------------------------------------------------
// Admin: autentikasi
// ---------------------------------------------------------------------------

export const loginSchema = z.object({
	username: z.string().trim().min(1, 'Username wajib diisi').max(60),
	password: z.string().min(1, 'Password wajib diisi').max(200)
});

export const changePasswordSchema = z
	.object({
		current_password: z.string().min(1, 'Password lama wajib diisi').max(200),
		new_password: strongPasswordSchema,
		confirm_password: z.string().min(1, 'Konfirmasi password wajib diisi').max(200)
	})
	.refine((value) => value.new_password === value.confirm_password, {
		path: ['confirm_password'],
		message: 'Konfirmasi password tidak sama'
	})
	.refine((value) => value.new_password !== value.current_password, {
		path: ['new_password'],
		message: 'Password baru tidak boleh sama dengan password lama'
	});

export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// ---------------------------------------------------------------------------
// Admin: produk
// ---------------------------------------------------------------------------

export const productInputSchema = z.object({
	code: productCodeSchema,
	name: productNameSchema,
	price: z.coerce
		.number()
		.int('Harga harus bilangan bulat rupiah')
		.min(0, 'Harga tidak boleh negatif')
		.max(LIMITS.MAX_PRODUCT_PRICE, 'Harga terlalu besar'),
	category: productCategorySchema,
	image_url: z
		.string()
		.trim()
		.max(600, 'URL gambar terlalu panjang')
		.nullable()
		.optional()
		.transform((value) => (value ? value : null)),
	stock: z.coerce
		.number()
		.int('Stok harus bilangan bulat')
		.min(0, 'Stok tidak boleh negatif')
		.max(LIMITS.MAX_PRODUCT_STOCK, 'Stok terlalu besar')
});

export type ProductInput = z.infer<typeof productInputSchema>;

export const productQuerySchema = z.object({
	search: z.string().trim().max(60).optional(),
	category: z.string().trim().max(LIMITS.MAX_PRODUCT_CATEGORY).optional()
});

// ---------------------------------------------------------------------------
// Admin: verifikasi pembayaran
// ---------------------------------------------------------------------------

export const approvePaymentSchema = z
	.object({
		/** Nominal yang benar-benar diterima di rekening/QRIS koperasi. */
		verified_amount: z.coerce
			.number()
			.int('Nominal harus bilangan bulat rupiah')
			.min(0, 'Nominal tidak boleh negatif'),
		note: z.string().trim().max(LIMITS.MAX_REVIEW_NOTE, 'Catatan terlalu panjang').optional(),
		/**
		 * Admin boleh tetap menyetujui walau nominal yang diterima berbeda dari tagihan
		 * (mis. siswa kurang transfer sedikit). Tanpa flag ini, backend menolak dengan
		 * AMOUNT_MISMATCH agar admin sadar ada selisih.
		 */
		override_mismatch: z.boolean().optional()
	})
	// Field asing dari browser ditolak (kontrak sama dengan createOrderSchema).
	.strict();

export const rejectPaymentSchema = z.object({
	reason: z
		.string()
		.trim()
		.min(3, 'Alasan penolakan minimal 3 karakter')
		.max(LIMITS.MAX_REJECTION_REASON, `Alasan maksimal ${LIMITS.MAX_REJECTION_REASON} karakter`),
	note: z.string().trim().max(LIMITS.MAX_REVIEW_NOTE, 'Catatan terlalu panjang').optional()
});

export type ApprovePaymentInput = z.infer<typeof approvePaymentSchema>;
export type RejectPaymentInput = z.infer<typeof rejectPaymentSchema>;

// ---------------------------------------------------------------------------
// Admin: pengaturan toko & QRIS
// ---------------------------------------------------------------------------

export const settingsUpdateSchema = z.object({
	store_open: z.boolean(),
	store_note: z
		.string()
		.trim()
		.max(LIMITS.MAX_STORE_NOTE, `Catatan maksimal ${LIMITS.MAX_STORE_NOTE} karakter`)
		.nullable()
		.optional()
		.transform((value) => (value === undefined ? undefined : value ? value : null)),
	/**
	 * String QRIS statis dari merchant. Opsional: bila tidak dikirim, nilai lama
	 * di database tidak diubah (mis. admin hanya menutup toko).
	 */
	qris_payload: z
		.string()
		.trim()
		.min(QRIS_LIMITS.MIN_PAYLOAD_LENGTH, 'String QRIS terlalu pendek')
		.max(QRIS_LIMITS.MAX_PAYLOAD_LENGTH, 'String QRIS terlalu panjang')
		.refine((value) => value.startsWith('000201'), 'String QRIS harus diawali "000201"')
		.optional(),
	qris_merchant_name: z
		.string()
		.trim()
		.max(60, 'Nama merchant maksimal 60 karakter')
		.nullable()
		.optional()
		.transform((value) => (value === undefined ? undefined : value ? value : null)),
	/** Nomor WA admin/penjaga koperasi yang bisa dihubungi siswa. */
	admin_wa_number: z
		.string()
		.trim()
		.max(20)
		.nullable()
		.optional()
		.transform((value) => (value === undefined ? undefined : value ? normalizeWaNumber(value) : null))
		.refine(
			(value) => value === undefined || value === null || isValidWaNumber(value),
			'Nomor WhatsApp admin tidak valid'
		),
	/**
	 * Jam operasional koperasi untuk teks tampilan (WIB). Bukan pembatas checkout:
	 * menutup pesanan tetap lewat `store_open`, slot pengambilan tetap dari `PICKUP_SLOTS`.
	 */
	open_time: timeOfDaySchema.nullable().optional(),
	close_time: timeOfDaySchema.nullable().optional()
});

export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;

export const qrisValidateSchema = z.object({
	payload: z
		.string()
		.trim()
		.min(QRIS_LIMITS.MIN_PAYLOAD_LENGTH, 'String QRIS terlalu pendek')
		.max(QRIS_LIMITS.MAX_PAYLOAD_LENGTH, 'String QRIS terlalu panjang')
});

export type QrisValidateInput = z.infer<typeof qrisValidateSchema>;

// ---------------------------------------------------------------------------
// Admin: daftar pesanan
// ---------------------------------------------------------------------------

export const orderListQuerySchema = z.object({
	status: z.string().trim().max(40).optional(),
	search: z.string().trim().max(60).optional(),
	from: isoDateSchema.optional(),
	to: isoDateSchema.optional(),
	page: z.coerce.number().int().min(1).optional(),
	limit: z.coerce.number().int().min(1).max(LIMITS.PAGE_SIZE_MAX).optional()
});

export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

/**
 * Filter opsional untuk ekspor CSV pesanan lunas.
 * Bila tidak diisi, ekspor memuat seluruh pesanan `DIBAYAR` (perilaku lama).
 */
export const exportOrdersQuerySchema = z
	.object({
		from: isoDateSchema.optional(),
		to: isoDateSchema.optional()
	})
	.refine((value) => !value.from || !value.to || diffIsoDays(value.from, value.to) >= 0, {
		path: ['from'],
		message: 'Tanggal awal harus sebelum atau sama dengan tanggal akhir'
	});

export type ExportOrdersQuery = z.infer<typeof exportOrdersQuerySchema>;

// ---------------------------------------------------------------------------
// Util
// ---------------------------------------------------------------------------

/** Ubah ZodError menjadi map field -> pesan pertama, dipakai untuk error 422. */
export function toFieldErrors(error: z.ZodError): Record<string, string> {
	const fieldErrors: Record<string, string> = {};
	for (const issue of error.issues) {
		const path = issue.path.length > 0 ? issue.path.join('.') : '_root';
		if (!fieldErrors[path]) fieldErrors[path] = issue.message;
	}
	return fieldErrors;
}

/** MIME yang diterima untuk bukti bayar. */
export const allowedProofMimeTypes: readonly string[] = PROOF_MIME_TYPES;

/** Kategori yang disarankan di form admin. */
export const suggestedCategories: readonly string[] = DEFAULT_CATEGORIES;
