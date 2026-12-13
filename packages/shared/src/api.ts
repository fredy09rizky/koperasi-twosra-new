import type { OrderStatus, PickupStatus } from './domain';

// ---------------------------------------------------------------------------
// Envelope respons API
// ---------------------------------------------------------------------------

export const API_ERROR_CODES = [
	'VALIDATION_ERROR',
	'UNAUTHORIZED',
	'SESSION_REPLACED',
	'FORBIDDEN',
	'NOT_FOUND',
	'RATE_LIMITED',
	'STORE_CLOSED',
	'STOCK_INSUFFICIENT',
	'ORDER_EXPIRED',
	'INVALID_ORDER_STATUS',
	'PAYMENT_NOT_CONFIGURED',
	'PROOF_REQUIRED',
	'PROOF_INVALID',
	'AMOUNT_MISMATCH',
	'QRIS_INVALID',
	'CSRF_REJECTED',
	'CONFLICT',
	'INTERNAL_ERROR'
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export type ApiSuccess<T> = { success: true; data: T };

export type ApiFailure = {
	success: false;
	code: ApiErrorCode;
	message: string;
	/** Pesan per field untuk formulir (path zod, mis. "customer.name"). */
	fieldErrors?: Record<string, string>;
};

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

// ---------------------------------------------------------------------------
// Produk
// ---------------------------------------------------------------------------

export type ProductDto = {
	id: number;
	code: string;
	name: string;
	price: number;
	category: string;
	image_url: string | null;
	stock: number;
	available_stock: number;
	created_at: string;
};

// ---------------------------------------------------------------------------
// Toko & QRIS publik
// ---------------------------------------------------------------------------

export type StorePublicDto = {
	app_name: string;
	open: boolean;
	note: string | null;
	qris_merchant_name: string | null;
	qris_image_url: string | null;
	admin_wa_number: string | null;
	/** Jam operasional untuk teks tampilan (WIB), bukan pembatas checkout. */
	open_time: string | null;
	close_time: string | null;
};

// ---------------------------------------------------------------------------
// Pesanan (sisi siswa)
// ---------------------------------------------------------------------------

export type OrderItemDto = {
	product_code: string;
	product_name: string;
	unit_price: number;
	quantity: number;
	line_total: number;
};

export type OrderStatusHistoryDto = {
	status: OrderStatus;
	at: string;
	note?: string | null;
};

export type StudentOrderDto = {
	id: string;
	lookup_token: string;
	/** Token untuk halaman verifikasi publik `/verifikasi/:token` dan QR pada struk. */
	verification_token: string;
	status: OrderStatus;
	pickup_status: PickupStatus;
	customer_name: string;
	customer_class: string;
	pickup_date: string;
	pickup_slot: string;
	pickup_slot_label: string;
	pickup_slot_time: string;
	subtotal: number;
	unique_code: number;
	total_amount: number;
	created_at: string;
	expires_at: string;
	paid_at: string | null;
	picked_up_at: string | null;
	proof_uploaded_at: string | null;
	rejection_reason: string | null;
	/** True bila siswa masih boleh mengunggah / mengganti bukti bayar. */
	can_upload_proof: boolean;
	/** True bila siswa masih boleh membatalkan pesanan. */
	can_cancel: boolean;
	/**
	 * Instruksi pembayaran (QRIS dinamis). Hanya diisi saat status
	 * `MENUNGGU_PEMBAYARAN`; status lain bernilai null. DTO admin selalu null.
	 */
	payment: PaymentInstructionDto | null;
	items: OrderItemDto[];
	history: OrderStatusHistoryDto[];
};

export type PaymentInstructionDto = {
	qris_string: string;
	qr_svg: string;
	merchant_name: string | null;
	amount: number;
	unique_code: number;
	expires_at: string;
};

export type CreateOrderResultDto = {
	order: StudentOrderDto;
	payment: PaymentInstructionDto;
};

export type UploadProofResultDto = {
	order_id: string;
	status: OrderStatus;
	proof_uploaded_at: string;
};

// ---------------------------------------------------------------------------
// Verifikasi publik
// ---------------------------------------------------------------------------

export type PublicVerificationDto = {
	valid: boolean;
	order_id: string;
	customer_name: string;
	customer_class: string;
	status: OrderStatus;
	pickup_status: PickupStatus;
	total_amount: number;
	created_at: string;
	paid_at: string | null;
	picked_up_at: string | null;
	items: OrderItemDto[];
};

// ---------------------------------------------------------------------------
// Admin: sesi
// ---------------------------------------------------------------------------

export type AdminSessionDto = {
	username: string;
	last_login_at: string | null;
};

// ---------------------------------------------------------------------------
// Admin: pesanan
// ---------------------------------------------------------------------------

export type AdminOrderSummaryDto = StudentOrderDto & {
	wa_number: string;
	has_proof: boolean;
};

export type PaymentReviewDto = {
	id: number;
	action: 'APPROVE' | 'REJECT';
	admin_username: string;
	verified_amount: number | null;
	note: string | null;
	created_at: string;
};

export type AdminOrderDetailDto = AdminOrderSummaryDto & {
	reviews: PaymentReviewDto[];
	proof_url: string | null;
};

export type PaginatedDto<T> = {
	items: T[];
	page: number;
	limit: number;
	total: number;
	total_pages: number;
};

export type OrderStatusCountDto = {
	status: OrderStatus;
	count: number;
};

// ---------------------------------------------------------------------------
// Admin: statistik
// ---------------------------------------------------------------------------

export type StatsRangeDto = {
	from: string;
	to: string;
	label: string;
};

export type StatsKpiDto = {
	gross_revenue: number;
	net_revenue: number;
	paid_orders: number;
	items_sold: number;
	average_order_value: number;
	pending_verification: number;
	waiting_payment: number;
};

export type StatsSeriesPointDto = {
	date: string;
	revenue: number;
	orders: number;
};

export type StatsTopProductDto = {
	product_code: string;
	product_name: string;
	quantity: number;
	revenue: number;
};

export type AdminStatsDto = {
	range: StatsRangeDto;
	kpi: StatsKpiDto;
	series: StatsSeriesPointDto[];
	top_products: StatsTopProductDto[];
	status_counts: OrderStatusCountDto[];
};

// ---------------------------------------------------------------------------
// Admin: pengaturan
// ---------------------------------------------------------------------------

export type AdminSettingsDto = {
	store_open: boolean;
	store_note: string | null;
	qris_payload: string | null;
	qris_merchant_name: string | null;
	qris_image_url: string | null;
	admin_wa_number: string | null;
	open_time: string | null;
	close_time: string | null;
	updated_at: string | null;
	updated_by: string | null;
};

export type QrisValidationDto = {
	valid: boolean;
	errors: string[];
	merchant_name: string | null;
	merchant_city: string | null;
	method: 'static' | 'dynamic';
	/** Hanya ada bila valid dan string statis: contoh QR dinamis dengan nominal percobaan. */
	dynamic_preview: string | null;
	preview_qr_svg: string | null;
	/** True bila payload sudah dinamis (punya nominal tetap) dan perlu diubah ke statis dulu. */
	already_dynamic: boolean;
};
