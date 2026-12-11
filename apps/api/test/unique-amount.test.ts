import { describe, expect, it } from 'vitest';
import {
	allocateUniqueCode,
	isRetryableOrderInsertCollision,
	isTotalAmountCollision
} from '../src/services/unique-amount';

describe('unique-amount', () => {
	it('mendeteksi bentrok index unik total_amount', () => {
		expect(isTotalAmountCollision(new Error('UNIQUE constraint failed: orders.total_amount'))).toBe(true);
		expect(isTotalAmountCollision(new Error('idx_orders_active_total_unique'))).toBe(true);
		expect(isTotalAmountCollision(new Error('UNIQUE constraint failed: products.code'))).toBe(false);
	});

	it('menganggap bentrok ID/token pesanan layak diulang', () => {
		expect(
			isRetryableOrderInsertCollision(new Error('UNIQUE constraint failed: orders.lookup_token'))
		).toBe(true);
		expect(isRetryableOrderInsertCollision(new Error('database is locked'))).toBe(false);
	});

	it('tidak pernah memilih kode yang membuat total bentrok', () => {
		const subtotal = 25000;
		const used = [25001, 25037, 25099];
		for (let attempt = 0; attempt < 200; attempt += 1) {
			const code = allocateUniqueCode(subtotal, used);
			expect(code).not.toBeNull();
			expect(code).toBeGreaterThanOrEqual(1);
			expect(code).toBeLessThanOrEqual(99);
			expect(used).not.toContain(subtotal + (code ?? 0));
		}
	});

	it('mengembalikan null bila seluruh 99 kode sudah terpakai', () => {
		const subtotal = 10000;
		const used = Array.from({ length: 99 }, (_, index) => subtotal + index + 1);
		expect(allocateUniqueCode(subtotal, used)).toBeNull();
	});

	it('memilih kode berbeda untuk total yang sama seiring percobaan', () => {
		const subtotal = 5000;
		const picked = new Set<number>();
		for (let attempt = 0; attempt < 120; attempt += 1) {
			const code = allocateUniqueCode(subtotal, []);
			if (code !== null) picked.add(code);
		}
		expect(picked.size).toBeGreaterThan(1);
	});
});
