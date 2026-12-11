import { describe, expect, it } from 'vitest';
import {
	CSV_BOM,
	buildCsvFileName,
	buildOrdersCsv,
	csvEscape,
	csvPhone,
	type CsvOrderRow
} from '../src/services/csv';

const baseOrder: CsvOrderRow = {
	id: 'ORD-20261212-AB12CD',
	created_at: '2026-12-12 02:17:34',
	paid_at: '2026-12-12 03:00:00',
	customer_name: 'Ahmad Fauzi',
	customer_class: 'XI TKJ',
	wa_number: '081234567890',
	pickup_date: '2026-12-13',
	pickup_slot: 'ISTIRAHAT_1',
	items: [
		{ product_name: 'Pulpen', quantity: 2 },
		{ product_name: 'Buku Tulis', quantity: 1 }
	],
	subtotal: 25000,
	unique_code: 37,
	total_amount: 25037,
	pickup_status: 'BELUM_DIAMBIL'
};

describe('csv export', () => {
	it('diawali BOM UTF-8 dan memakai delimiter titik koma', () => {
		const csv = buildOrdersCsv([baseOrder]);
		expect(csv.startsWith(CSV_BOM)).toBe(true);
		expect(csv.split('\r\n')[0]).toContain('order_id;created_at;');
	});

	it('menulis nomor WA sebagai formula teks 62 agar tidak jadi notasi ilmiah', () => {
		expect(csvPhone('081234567890')).toBe('="6281234567890"');
		expect(csvPhone('+62 812-3456-7890')).toBe('="6281234567890"');
		expect(buildOrdersCsv([baseOrder])).toContain('="6281234567890"');
	});

	it('meng-escape kutip, delimiter, dan newline sesuai RFC-4180', () => {
		expect(csvEscape('teks biasa')).toBe('teks biasa');
		expect(csvEscape('a;b')).toBe('"a;b"');
		expect(csvEscape('kata "kutip"')).toBe('"kata ""kutip"""');
		expect(csvEscape('baris1\nbaris2')).toBe('"baris1\nbaris2"');
	});

	it('memuat seluruh kolom kontrak dan item yang bisa dibaca', () => {
		const csv = buildOrdersCsv([baseOrder]);
		const [header = '', row = ''] = csv.slice(1).split('\r\n');
		expect(header?.split(';')).toEqual([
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
		]);
		expect(row).toContain('2x Pulpen | 1x Buku Tulis');
		expect(row).toContain('25037');
	});

	it('nama file memakai tanggal WIB', () => {
		expect(buildCsvFileName(new Date('2026-12-11T18:30:00Z'))).toBe('pesanan-koperasi-2026-12-12.csv');
	});
});
