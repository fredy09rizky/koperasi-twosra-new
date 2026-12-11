import { describe, expect, it } from 'vitest';
import { ORDER_ID_PATTERN, todayWib } from '@koperasi/shared';
import { generateLookupToken, generateOrderId, generateVerificationToken } from '../src/lib/ids';

describe('ids', () => {
	it('membuat ID pesanan sesuai pola ORD-YYYYMMDD-XXXXXX dengan tanggal WIB', () => {
		const id = generateOrderId(new Date('2026-12-11T18:30:00Z')); // 12 Des 01:30 WIB
		expect(ORDER_ID_PATTERN.test(id)).toBe(true);
		expect(id).toContain(todayWib(new Date('2026-12-11T18:30:00Z')).replace(/-/g, ''));
	});

	it('ID pesanan unik antar pemanggilan', () => {
		const ids = new Set(Array.from({ length: 200 }, () => generateOrderId()));
		expect(ids.size).toBe(200);
	});

	it('token lookup & verifikasi berbeda dan URL-safe', () => {
		const lookup = generateLookupToken();
		const verification = generateVerificationToken();
		expect(lookup).not.toBe(verification);
		expect(lookup).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(verification).toMatch(/^[A-Za-z0-9_-]+$/);
	});
});
