import { describe, expect, it } from 'vitest';
import { computeSubtotal, computeTotal, isBelowMinimumOrder } from '../src/services/pricing';

describe('pricing', () => {
	it('menghitung subtotal dari harga DB, bukan dari browser', () => {
		const subtotal = computeSubtotal([
			{ code: 'P001', unitPrice: 3000, quantity: 2 },
			{ code: 'P002', unitPrice: 7500, quantity: 1 }
		]);
		expect(subtotal).toBe(13500);
	});

	it('menambahkan kode unik ke total', () => {
		expect(computeTotal(25000, 37)).toBe(25037);
	});

	it('menandai pesanan di bawah total minimum', () => {
		expect(isBelowMinimumOrder(999)).toBe(true);
		expect(isBelowMinimumOrder(1000)).toBe(false);
	});
});
