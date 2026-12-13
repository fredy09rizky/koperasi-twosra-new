import { normalizeWaNumber, todayWib } from '@koperasi/shared';
import { wibDateTimeText } from '../lib/time';

export const CSV_BOM = '\uFEFF';
export const CSV_DELIMITER = ';';

export const CSV_HEADERS = [
	'order_id',
	'created_at',
	'paid_at',
	'customer_name',
	'customer_class',
	'wa_number',
	'pickup_date',
	'pickup_slot',
	'items',
	'subtotal',
	'unique_code',
	'total_amount',
	'pickup_status'
] as const;

export type CsvOrderRow = {
	id: string;
	created_at: string;
	paid_at: string | null;
	customer_name: string;
	customer_class: string;
	wa_number: string;
	pickup_date: string;
	pickup_slot: string;
	items: readonly { product_name: string; quantity: number }[];
	subtotal: number;
	unique_code: number;
	total_amount: number;
	pickup_status: string;
};

/**
 * Escape RFC-4180: bungkus dengan kutip bila mengandung delimiter/kutip/newline.
 * Nilai yang dibuka Excel sebagai formula (`=`, `+`, `-`, `@`, tab, CR) diberi
 * awalan apostrof agar tidak dieksekusi (CSV formula injection).
 */
export function csvEscape(value: string): string {
	const text = String(value ?? '');
	const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
	if (safe.includes(CSV_DELIMITER) || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
		return `"${safe.replace(/"/g, '""')}"`;
	}
	return safe;
}

/** Nomor WA dibuat formula `="62..."` agar Excel tidak mengubahnya jadi notasi ilmiah. */
export function csvPhone(raw: string): string {
	const normalized = normalizeWaNumber(String(raw ?? '')).replace(/\D/g, '');
	const international = normalized.startsWith('0') ? `62${normalized.slice(1)}` : normalized;
	return `="${international}"`;
}

export function buildOrdersCsv(orders: readonly CsvOrderRow[]): string {
	const lines: string[] = [CSV_HEADERS.join(CSV_DELIMITER)];

	for (const order of orders) {
		const itemsText = order.items.map((item) => `${item.quantity}x ${item.product_name}`).join(' | ');
		const fields: string[] = [
			csvEscape(order.id),
			csvEscape(wibDateTimeText(order.created_at)),
			csvEscape(wibDateTimeText(order.paid_at)),
			csvEscape(order.customer_name),
			csvEscape(order.customer_class),
			csvPhone(order.wa_number),
			csvEscape(order.pickup_date),
			csvEscape(order.pickup_slot),
			csvEscape(itemsText),
			String(order.subtotal),
			String(order.unique_code),
			String(order.total_amount),
			csvEscape(order.pickup_status)
		];
		lines.push(fields.join(CSV_DELIMITER));
	}

	return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}

export function buildCsvFileName(now: Date = new Date()): string {
	return `pesanan-koperasi-${todayWib(now)}.csv`;
}
