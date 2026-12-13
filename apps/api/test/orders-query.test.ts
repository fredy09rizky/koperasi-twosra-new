import { describe, expect, it } from 'vitest';
import { escapeLikePattern, getItemsForOrders, getUsedActiveTotals, listAdminOrders } from '../src/db/orders';
import { createFakeD1, makeOrderItemRow } from './test-fixtures';

describe('getItemsForOrders — pemecahan query IN', () => {
	it('memecah id > 90 menjadi beberapa query agar tidak melewati batas parameter D1', async () => {
		const ids = Array.from(
			{ length: 150 },
			(_, index) => `ORD-20261212-${String(index).padStart(6, '0')}`
		);
		const { db, captured } = createFakeD1({ items: [makeOrderItemRow()] });

		await getItemsForOrders(db, ids);

		const itemQueries = captured.filter((statement) => statement.sql.includes('FROM order_items'));
		expect(itemQueries).toHaveLength(2);
		for (const query of itemQueries) {
			const placeholders = query.sql.match(/\?/g) ?? [];
			expect(placeholders.length).toBeLessThanOrEqual(90);
		}
		expect(itemQueries[0]?.params).toHaveLength(90);
		expect(itemQueries[1]?.params).toHaveLength(60);
	});

	it('mengembalikan map kosong tanpa query bila tidak ada id', async () => {
		const { db, captured } = createFakeD1();
		const result = await getItemsForOrders(db, []);
		expect(result.size).toBe(0);
		expect(captured).toHaveLength(0);
	});
});

describe('getUsedActiveTotals — jaminan nominal pesanan aktif', () => {
	it('menghitung DITOLAK sebagai pemakai nominal sampai kedaluwarsa', async () => {
		const { db, captured } = createFakeD1();
		await getUsedActiveTotals(db, 1000, 1099);

		const sql = captured[0]?.sql ?? '';
		expect(sql).toContain("status IN ('MENUNGGU_PEMBAYARAN', 'MENUNGGU_VERIFIKASI', 'DITOLAK')");
		expect(captured[0]?.params).toEqual([1000, 1099]);
	});
});

describe('pencarian admin — escape wildcard LIKE', () => {
	it('meng-escape %, _, dan backslash agar tidak mencocokkan seluruh tabel', () => {
		expect(escapeLikePattern('budi')).toBe('%budi%');
		expect(escapeLikePattern('100%')).toBe('%100\\%%');
		expect(escapeLikePattern('a_b')).toBe('%a\\_b%');
		expect(escapeLikePattern('a\\b')).toBe('%a\\\\b%');
	});

	it('query daftar pesanan memakai klausa ESCAPE dan parameter yang sudah di-escape', async () => {
		const { db, captured } = createFakeD1();
		await listAdminOrders(db, { search: '50%', limit: 20, offset: 0 });

		const sql = captured[0]?.sql ?? '';
		expect(sql).toContain("LIKE ? ESCAPE '\\'");
		expect(captured[0]?.params).toEqual(['%50\\%%', '%50\\%%', '%50\\%%', 20, 0]);
	});
});
