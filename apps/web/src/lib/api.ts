/**
 * Klien fetch bertipe untuk REST API Koperasi TWOSRA.
 * Semua respons memakai envelope `{ success, data }` / `{ success:false, code, message, fieldErrors }`.
 * Kesalahan selalu dilempar sebagai `ApiError` agar pemanggil tidak perlu memeriksa status HTTP.
 */
import type {
	AdminOrderDetailDto,
	AdminOrderSummaryDto,
	AdminSessionDto,
	AdminSettingsDto,
	AdminStatsDto,
	ApiErrorCode,
	CreateOrderResultDto,
	PaginatedDto,
	ProductDto,
	ProductInput,
	PublicVerificationDto,
	QrisValidationDto,
	StorePublicDto,
	StudentOrderDto,
	UploadProofResultDto
} from '@koperasi/shared';

const API_BASE = '/api';

type FailureBody = {
	success: false;
	code: ApiErrorCode;
	message: string;
	fieldErrors?: Record<string, string>;
	retry_after_seconds?: number;
	[key: string]: unknown;
};

export class ApiError extends Error {
	readonly code: ApiErrorCode | 'NETWORK_ERROR';
	readonly status: number;
	readonly fieldErrors: Record<string, string>;
	readonly details: Record<string, unknown>;
	readonly retryAfterSeconds: number | null;

	constructor(
		code: ApiErrorCode | 'NETWORK_ERROR',
		message: string,
		status: number,
		fieldErrors: Record<string, string> = {},
		details: Record<string, unknown> = {}
	) {
		super(message);
		this.name = 'ApiError';
		this.code = code;
		this.status = status;
		this.fieldErrors = fieldErrors;
		this.details = details;
		const retryAfter = details['retry_after_seconds'];
		this.retryAfterSeconds = typeof retryAfter === 'number' ? retryAfter : null;
	}

	get isNetworkError(): boolean {
		return this.code === 'NETWORK_ERROR';
	}

	/** Apakah kesalahan ini pantas dicoba ulang (jaringan / server). */
	get isRetryable(): boolean {
		return this.code === 'NETWORK_ERROR' || this.status >= 500 || this.status === 429;
	}
}

function statusToCode(status: number): ApiErrorCode {
	if (status === 400 || status === 422) return 'VALIDATION_ERROR';
	if (status === 401) return 'UNAUTHORIZED';
	if (status === 403) return 'FORBIDDEN';
	if (status === 404) return 'NOT_FOUND';
	if (status === 409) return 'CONFLICT';
	if (status === 413) return 'PROOF_INVALID';
	if (status === 429) return 'RATE_LIMITED';
	if (status === 503) return 'PAYMENT_NOT_CONFIGURED';
	return 'INTERNAL_ERROR';
}

function fallbackMessage(status: number): string {
	if (status === 0) return 'Koneksi terputus. Periksa jaringan lalu coba lagi.';
	if (status === 401) return 'Sesi admin berakhir. Silakan masuk lagi.';
	if (status === 403) return 'Akses ditolak.';
	if (status === 404) return 'Data tidak ditemukan.';
	if (status === 409) return 'Data sudah berubah. Muat ulang lalu coba lagi.';
	if (status === 413) return 'File terlalu besar.';
	if (status === 429) return 'Terlalu banyak permintaan. Tunggu sebentar.';
	if (status >= 500) return 'Terjadi gangguan di server. Coba lagi.';
	return 'Permintaan tidak dapat diproses.';
}

function notifyAuthProblem(code: ApiErrorCode | 'NETWORK_ERROR'): void {
	if (typeof window === 'undefined') return;
	if (code !== 'UNAUTHORIZED' && code !== 'SESSION_REPLACED') return;
	window.dispatchEvent(new CustomEvent('koperasi:auth-problem', { detail: { code } }));
}

function parseFailure(status: number, body: unknown): ApiError {
	const failure = (body ?? {}) as Partial<FailureBody>;
	const code = typeof failure.code === 'string' ? failure.code : statusToCode(status);
	const message = typeof failure.message === 'string' ? failure.message : fallbackMessage(status);
	const fieldErrors =
		failure.fieldErrors && typeof failure.fieldErrors === 'object' ? failure.fieldErrors : {};
	const details: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(failure)) {
		if (key !== 'success' && key !== 'code' && key !== 'message' && key !== 'fieldErrors') {
			details[key] = value;
		}
	}
	return new ApiError(code, message, status, fieldErrors, details);
}

function isFailureEnvelope(body: unknown): body is FailureBody {
	return typeof body === 'object' && body !== null && (body as { success?: unknown }).success === false;
}

function unwrap<T>(status: number, body: unknown): T {
	if (isFailureEnvelope(body)) throw parseFailure(status, body);
	if (typeof body === 'object' && body !== null && 'data' in body) {
		return (body as { data: T }).data;
	}
	return body as T;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
	let response: Response;
	try {
		response = await fetch(`${API_BASE}${path}`, {
			credentials: 'same-origin',
			...init,
			headers: {
				Accept: 'application/json',
				...(init.body && !(init.body instanceof FormData)
					? { 'Content-Type': 'application/json' }
					: {}),
				...init.headers
			}
		});
	} catch {
		throw new ApiError('NETWORK_ERROR', fallbackMessage(0), 0);
	}

	let body: unknown = null;
	const contentType = response.headers.get('content-type') ?? '';
	if (contentType.includes('application/json')) {
		body = await response.json().catch(() => null);
	}

	if (!response.ok || isFailureEnvelope(body)) {
		const error = parseFailure(response.status, body);
		// 401 pada pengecekan sesi awal adalah kondisi normal (belum login).
		if (
			response.status === 401 &&
			path.startsWith('/admin') &&
			path !== '/admin/login' &&
			path !== '/admin/session'
		) {
			notifyAuthProblem(error.code);
		}
		throw error;
	}

	return unwrap<T>(response.status, body);
}

function jsonInit(method: string, payload?: unknown): RequestInit {
	return {
		method,
		body: payload === undefined ? undefined : JSON.stringify(payload)
	};
}

/** Unggah multipart dengan progres (XHR) — dipakai untuk bukti bayar & gambar. */
function upload<T>(
	path: string,
	field: string,
	file: File,
	onProgress?: (percent: number) => void
): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const form = new FormData();
		form.append(field, file);

		const xhr = new XMLHttpRequest();
		xhr.open('POST', `${API_BASE}${path}`);
		xhr.setRequestHeader('Accept', 'application/json');
		xhr.withCredentials = true;

		xhr.upload.addEventListener('progress', (event) => {
			if (event.lengthComputable && onProgress) {
				onProgress(Math.round((event.loaded / event.total) * 100));
			}
		});

		xhr.addEventListener('load', () => {
			let body: unknown = null;
			if (xhr.responseText) {
				try {
					body = JSON.parse(xhr.responseText) as unknown;
				} catch {
					body = null;
				}
			}
			if (xhr.status >= 200 && xhr.status < 300 && !isFailureEnvelope(body)) {
				try {
					resolve(unwrap<T>(xhr.status, body));
				} catch (error) {
					reject(error);
				}
				return;
			}
			const error = parseFailure(xhr.status, body);
			if (xhr.status === 401) notifyAuthProblem(error.code);
			reject(error);
		});

		xhr.addEventListener('error', () => {
			reject(new ApiError('NETWORK_ERROR', fallbackMessage(0), 0));
		});
		xhr.addEventListener('abort', () => {
			reject(new ApiError('NETWORK_ERROR', 'Unggahan dibatalkan.', 0));
		});

		xhr.send(form);
	});
}

function toQuery(params: Record<string, string | number | undefined | null>): string {
	const search = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null || value === '') continue;
		search.set(key, String(value));
	}
	const query = search.toString();
	return query ? `?${query}` : '';
}

// ---------------------------------------------------------------------------
// Tipe parameter daftar pesanan admin
// ---------------------------------------------------------------------------

export type AdminOrderListParams = {
	status?: string;
	search?: string;
	from?: string;
	to?: string;
	page?: number;
	limit?: number;
};

function orderListQuery(params: AdminOrderListParams): string {
	return toQuery({
		status: params.status,
		search: params.search,
		from: params.from,
		to: params.to,
		page: params.page,
		limit: params.limit
	});
}

// ---------------------------------------------------------------------------
// URL yang dibuka langsung browser (stream gambar / unduhan)
// ---------------------------------------------------------------------------

export const urls = {
	orderProof: (token: string) => `${API_BASE}/orders/${encodeURIComponent(token)}/proof`,
	adminOrderProof: (id: string) => `${API_BASE}/admin/orders/${encodeURIComponent(id)}/proof`,
	/** CSV berisi seluruh pesanan lunas (endpoint tidak menerima filter tanggal). */
	adminOrdersCsv: `${API_BASE}/admin/orders/export.csv`
};

/**
 * Unduh CSV pesanan lunas lewat `fetch` ber-kredensial, bukan navigasi biasa.
 * Navigasi langsung akan menampilkan JSON mentah bila sesi sudah berakhir dan
 * meninggalkan SPA tanpa notifikasi.
 * `from`/`to` (opsional, format YYYY-MM-DD WIB) mempersempit isi ekspor.
 */
export async function downloadAdminOrdersCsv(params: { from?: string; to?: string } = {}): Promise<number> {
	const query = toQuery({ from: params.from, to: params.to });
	let response: Response;
	try {
		response = await fetch(`${urls.adminOrdersCsv}${query}`, {
			credentials: 'same-origin',
			headers: { Accept: 'text/csv' }
		});
	} catch {
		throw new ApiError('NETWORK_ERROR', fallbackMessage(0), 0);
	}

	if (!response.ok) {
		let body: unknown = null;
		if ((response.headers.get('content-type') ?? '').includes('application/json')) {
			body = await response.json().catch(() => null);
		}
		const error = parseFailure(response.status, body);
		if (response.status === 401) notifyAuthProblem(error.code);
		throw error;
	}

	const blob = await response.blob();
	const disposition = response.headers.get('content-disposition') ?? '';
	const matched = /filename="?([^";]+)"?/i.exec(disposition);
	const fileName = matched?.[1]?.trim() || 'pesanan-koperasi.csv';
	const objectUrl = URL.createObjectURL(blob);
	const anchor = document.createElement('a');
	anchor.href = objectUrl;
	anchor.download = fileName;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
	return blob.size;
}

// ---------------------------------------------------------------------------
// Endpoint
// ---------------------------------------------------------------------------

type ProductsEnvelope = { products: ProductDto[] };

export const api = {
	// Publik & siswa
	products: async (): Promise<ProductDto[]> => {
		const data = await request<ProductsEnvelope>('/products');
		return data.products ?? [];
	},
	store: () => request<StorePublicDto>('/store'),
	createOrder: (payload: { customer: unknown; items: { code: string; quantity: number }[] }) =>
		request<CreateOrderResultDto>('/orders', jsonInit('POST', payload)),
	order: (token: string) => request<StudentOrderDto>(`/orders/${encodeURIComponent(token)}`),
	uploadProof: (token: string, file: File, onProgress?: (percent: number) => void) =>
		upload<UploadProofResultDto>(`/orders/${encodeURIComponent(token)}/proof`, 'proof', file, onProgress),
	cancelOrder: (token: string) =>
		request<unknown>(`/orders/${encodeURIComponent(token)}/cancel`, jsonInit('POST', {})),
	verifyOrder: (token: string) => request<PublicVerificationDto>(`/verify/${encodeURIComponent(token)}`),

	// Admin: sesi
	login: (payload: { username: string; password: string }) =>
		request<AdminSessionDto>('/admin/login', jsonInit('POST', payload)),
	logout: () => request<unknown>('/admin/logout', jsonInit('POST', {})),
	session: () => request<AdminSessionDto>('/admin/session'),
	changePassword: (payload: { current_password: string; new_password: string; confirm_password: string }) =>
		request<unknown>('/admin/password', jsonInit('POST', payload)),

	// Admin: pesanan
	adminOrders: (params: AdminOrderListParams) =>
		request<PaginatedDto<AdminOrderSummaryDto>>(`/admin/orders${orderListQuery(params)}`),
	adminOrder: (id: string) => request<AdminOrderDetailDto>(`/admin/orders/${encodeURIComponent(id)}`),
	approveOrder: (
		id: string,
		payload: { verified_amount: number; note?: string; override_mismatch?: boolean }
	) =>
		request<AdminOrderDetailDto>(
			`/admin/orders/${encodeURIComponent(id)}/approve`,
			jsonInit('POST', payload)
		),
	rejectOrder: (id: string, payload: { reason: string; note?: string }) =>
		request<AdminOrderDetailDto>(
			`/admin/orders/${encodeURIComponent(id)}/reject`,
			jsonInit('POST', payload)
		),
	pickupOrder: (id: string) =>
		request<AdminOrderDetailDto>(`/admin/orders/${encodeURIComponent(id)}/pickup`, jsonInit('POST', {})),

	// Admin: produk
	adminProducts: async (): Promise<ProductDto[]> => {
		const data = await request<ProductsEnvelope>('/admin/products');
		return data.products ?? [];
	},
	createProduct: async (payload: ProductInput): Promise<ProductDto> => {
		const data = await request<{ product: ProductDto }>('/admin/products', jsonInit('POST', payload));
		return data.product;
	},
	updateProduct: async (id: number, payload: ProductInput): Promise<ProductDto> => {
		const data = await request<{ product: ProductDto }>(
			`/admin/products/${id}`,
			jsonInit('PUT', payload)
		);
		return data.product;
	},
	deleteProduct: (id: number) => request<unknown>(`/admin/products/${id}`, jsonInit('DELETE')),
	uploadProductImage: (file: File) => upload<{ image_url: string }>('/admin/products/image', 'image', file),

	// Admin: pengaturan
	settings: () => request<AdminSettingsDto>('/admin/settings'),
	updateSettings: (payload: unknown) =>
		request<AdminSettingsDto>('/admin/settings', jsonInit('PUT', payload)),
	validateQris: (payload: string) =>
		request<QrisValidationDto>('/admin/settings/validate-qris', jsonInit('POST', { payload })),
	uploadQrisImage: (file: File) =>
		upload<{ image_url: string }>('/admin/settings/qris-image', 'image', file),
	deleteQrisImage: () => request<unknown>('/admin/settings/qris-image', jsonInit('DELETE')),

	// Admin: lain-lain
	stats: (params: { from?: string; to?: string }) =>
		request<AdminStatsDto>(`/admin/stats${toQuery({ from: params.from, to: params.to })}`),
	imagePolicy: () => request<{ allowed_domains: string[] }>('/admin/image-policy')
};
