import { calculateCrc16 } from '@koperasi/qris';
import type { SettingsRow } from '../src/db/settings';
import type { OrderItemRow, OrderRow, PaymentReviewRow } from '../src/db/orders';

export type CapturedStatement = { sql: string; params: unknown[] };

function tlv(tag: string, value: string): string {
	return `${tag}${String(value.length).padStart(2, '0')}${value}`;
}

/** Payload QRIS statis sintetis tapi struktural valid (bukan merchant nyata). */
export function buildSyntheticStaticQris(): string {
	const merchantAccount = tlv('00', 'ID.CO.EXAMPLE.WWW') + tlv('01', '936000000000000') + tlv('03', 'UMI');
	const body =
		tlv('00', '01') +
		tlv('01', '11') +
		tlv('26', merchantAccount) +
		tlv('52', '5812') +
		tlv('53', '360') +
		tlv('58', 'ID') +
		tlv('59', 'KOPERASI TWOSRA') +
		tlv('60', 'JAKARTA');
	const crcInput = `${body}6304`;
	return `${crcInput}${calculateCrc16(crcInput)}`;
}

export function makeOrderRow(overrides: Partial<OrderRow> = {}): OrderRow {
	return {
		id: 'ORD-20261212-AB12CD',
		lookup_token: 'lookup-token-rahasia',
		verification_token: 'verification-token-publik',
		customer_name: 'Ahmad Fauzi',
		customer_class: 'XI TKJ',
		wa_number: '081234567890',
		pickup_date: '2026-12-13',
		pickup_slot: 'ISTIRAHAT_1',
		subtotal: 25000,
		unique_code: 37,
		total_amount: 25037,
		status: 'MENUNGGU_PEMBAYARAN',
		qris_payload: buildSyntheticStaticQris(),
		qris_generated_at: '2026-12-12 02:17:34',
		proof_object_key: null,
		proof_content_type: null,
		proof_size: null,
		proof_sha256: null,
		proof_attempts: 0,
		proof_uploaded_at: null,
		verified_amount: null,
		rejection_reason: null,
		pickup_status: 'BELUM_DIAMBIL',
		picked_up_at: null,
		expires_at: '2026-12-12 04:17:34',
		paid_at: null,
		reviewed_by: null,
		reviewed_at: null,
		created_at: '2026-12-12 02:17:34',
		updated_at: '2026-12-12 02:17:34',
		...overrides
	};
}

export function makeOrderItemRow(overrides: Partial<OrderItemRow> = {}): OrderItemRow {
	return {
		order_id: 'ORD-20261212-AB12CD',
		product_id: 1,
		product_code: 'P001',
		product_name: 'Pulpen',
		unit_price: 3000,
		quantity: 2,
		line_total: 6000,
		...overrides
	};
}

export function makeSettingsRow(overrides: Partial<SettingsRow> = {}): SettingsRow {
	return {
		store_open: 1,
		store_note: null,
		qris_payload: buildSyntheticStaticQris(),
		qris_merchant_name: 'KOPERASI TWOSRA',
		qris_image_key: null,
		admin_wa_number: null,
		open_time: '07:00',
		close_time: '15:30',
		updated_at: null,
		updated_by: null,
		...overrides
	};
}

export type FakeD1Options = {
	order?: OrderRow | null;
	items?: OrderItemRow[];
	reviews?: PaymentReviewRow[];
	settings?: SettingsRow | null;
	updateChanges?: number;
};

/**
 * D1 palsu minimal: cukup untuk menguji route baca pesanan & patch pengaturan
 * tanpa database nyata. Semua statement yang dieksekusi direkam di `captured`.
 */
export function createFakeD1(options: FakeD1Options = {}): {
	db: D1Database;
	captured: CapturedStatement[];
} {
	const captured: CapturedStatement[] = [];

	const db = {
		prepare(sql: string) {
			const record: CapturedStatement = { sql, params: [] };
			captured.push(record);
			const statement = {
				bind(...params: unknown[]) {
					record.params = params;
					return statement;
				},
				async first() {
					if (sql.includes('rate_limit_windows')) {
						return { count: 1, reset_at: 9_999_999_999 };
					}
					if (sql.includes('FROM orders')) return options.order ?? null;
					if (sql.includes('FROM app_settings')) return options.settings ?? null;
					return null;
				},
				async all() {
					if (sql.includes('FROM order_items')) {
						return { success: true, results: options.items ?? [], meta: { changes: 0 } };
					}
					if (sql.includes('FROM payment_reviews')) {
						return { success: true, results: options.reviews ?? [], meta: { changes: 0 } };
					}
					return { success: true, results: [], meta: { changes: 0 } };
				},
				async run() {
					return {
						success: true,
						results: [],
						meta: { changes: options.updateChanges ?? 1 }
					};
				}
			};
			return statement;
		},
		async batch(statements: unknown[]) {
			return statements.map(() => ({ success: true, results: [], meta: { changes: 1 } }));
		}
	} as unknown as D1Database;

	return { db, captured };
}
