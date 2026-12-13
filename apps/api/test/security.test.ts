import { describe, expect, it } from 'vitest';
import { collectEnvProblems } from '../src/lib/env';
import {
	approvePaymentSchema,
	createOrderSchema,
	isPlausibleOrderToken,
	isoDateSchema
} from '@koperasi/shared';
import type { Bindings } from '../src/types';
import {
	isBlockedHostname,
	isHostnameAllowed,
	resolveImageAllowedDomains,
	resolveImageSource
} from '../src/services/image-optimizer';
import { sanitizeFileKey } from '../src/services/images';

const REQUEST_URL = 'https://koperasi.example.com/api/image-optimize?url=x';

describe('image-optimizer policy', () => {
	it('memblokir localhost dan IP privat/literal', () => {
		expect(isBlockedHostname('localhost')).toBe(true);
		expect(isBlockedHostname('app.localhost')).toBe(true);
		expect(isBlockedHostname('127.0.0.1')).toBe(true);
		expect(isBlockedHostname('10.1.2.3')).toBe(true);
		expect(isBlockedHostname('192.168.1.10')).toBe(true);
		expect(isBlockedHostname('172.16.0.1')).toBe(true);
		expect(isBlockedHostname('169.254.169.254')).toBe(true);
		expect(isBlockedHostname('::1')).toBe(true);
		expect(isBlockedHostname('8.8.8.8')).toBe(false);
		expect(isBlockedHostname('images.pexels.com')).toBe(false);
	});

	it('menolak protokol tidak aman dan route optimizer itu sendiri', () => {
		expect(resolveImageSource('file:///etc/passwd', REQUEST_URL)).toBeNull();
		expect(resolveImageSource('https://localhost/x.jpg', REQUEST_URL)).toBeNull();
		expect(
			resolveImageSource('https://koperasi.example.com/api/image-optimize?url=y', REQUEST_URL)
		).toBeNull();
		expect(resolveImageSource('https://images.pexels.com/foto.jpg', REQUEST_URL)?.hostname).toBe(
			'images.pexels.com'
		);
	});

	it('allowlist mendukung domain dan subdomain', () => {
		const allowed = ['images.pexels.com'];
		expect(isHostnameAllowed('images.pexels.com', allowed)).toBe(true);
		expect(isHostnameAllowed('cdn.images.pexels.com', allowed)).toBe(true);
		expect(isHostnameAllowed('pexels.com.evil.com', allowed)).toBe(false);
		expect(isHostnameAllowed('evil.com', allowed)).toBe(false);
	});

	it('membaca domain dari env dengan fallback default', () => {
		expect(resolveImageAllowedDomains({} as Bindings)).toEqual(['images.pexels.com', 'i.ibb.co']);
		const custom = resolveImageAllowedDomains({
			IMAGE_ALLOWED_DOMAINS: 'cdn.sekolah.id, IMAGES.PEXELS.COM'
		} as Bindings);
		expect(custom).toEqual(['cdn.sekolah.id', 'images.pexels.com']);
	});

	it('hanya menerima nama file satu segmen tanpa path traversal', () => {
		expect(sanitizeFileKey('abc-123.webp')).toBe('abc-123.webp');
		expect(sanitizeFileKey('../secret')).toBeNull();
		expect(sanitizeFileKey('a/b.png')).toBeNull();
		expect(sanitizeFileKey('')).toBeNull();
	});
});

describe('validasi tanggal kalender', () => {
	it('menerima tanggal yang benar-benar ada di kalender', () => {
		expect(isoDateSchema.safeParse('2026-12-13').success).toBe(true);
		expect(isoDateSchema.safeParse('2026-02-28').success).toBe(true);
	});

	it('menolak bulan/hari di luar kalender agar tidak berakhir 500 atau bergeser', () => {
		expect(isoDateSchema.safeParse('2026-13-01').success).toBe(false);
		expect(isoDateSchema.safeParse('2026-02-30').success).toBe(false);
		expect(isoDateSchema.safeParse('13-12-2026').success).toBe(false);
	});
});

describe('validasi environment', () => {
	const base = { ENVIRONMENT: 'production', JWT_SECRET: 'x'.repeat(40) } as Bindings;

	it('menolak JWT_SECRET acak-panjang tapi masih nilai contoh di production', () => {
		const problems = collectEnvProblems({
			...base,
			JWT_SECRET: 'ganti-dengan-secret-acak-minimal-32-karakter-untuk-development'
		} as Bindings);
		expect(problems.join(' ')).toContain('nilai contoh');
	});

	it('menerima secret acak di production dan tidak menolak nilai contoh di development', () => {
		expect(collectEnvProblems({ ...base, JWT_SECRET: 'Zx9'.repeat(14) } as Bindings)).toEqual([]);
		expect(
			collectEnvProblems({
				ENVIRONMENT: 'development',
				JWT_SECRET: 'ganti-dengan-secret-acak-minimal-32-karakter-untuk-development'
			} as Bindings)
		).toEqual([]);
	});
});

describe('bentuk token pesanan', () => {
	it('menerima token base64url sepanjang yang dihasilkan server', () => {
		expect(isPlausibleOrderToken('a'.repeat(32))).toBe(true);
		expect(isPlausibleOrderToken('AbC-123_xyz'.padEnd(24, 'Q'))).toBe(true);
	});

	it('menolak token kosong, terlalu pendek, atau berisi karakter aneh', () => {
		expect(isPlausibleOrderToken('')).toBe(false);
		expect(isPlausibleOrderToken('pendek')).toBe(false);
		expect(isPlausibleOrderToken('<script>alert(1)</script>')).toBe(false);
		expect(isPlausibleOrderToken('a'.repeat(80))).toBe(false);
	});
});

describe('skema bersarang strict', () => {
	const orderBody = {
		customer: {
			name: 'Ahmad Fauzi',
			class: 'XI TKJ',
			wa_number: '081234567890',
			pickup_date: '2026-12-13',
			pickup_slot: 'ISTIRAHAT_1'
		},
		items: [{ code: 'P001', quantity: 1 }]
	};

	it('createOrderSchema menerima bentuk normal tetapi menolak field asing di dalam customer', () => {
		expect(createOrderSchema.safeParse(orderBody).success).toBe(true);
		const withExtra = {
			...orderBody,
			customer: { ...orderBody.customer, total: 1000 }
		};
		expect(createOrderSchema.safeParse(withExtra).success).toBe(false);
	});

	it('approvePaymentSchema menolak field asing dari browser', () => {
		expect(approvePaymentSchema.safeParse({ verified_amount: 1000 }).success).toBe(true);
		expect(
			approvePaymentSchema.safeParse({ verified_amount: 1000, disetujui_oleh: 'admin' }).success
		).toBe(false);
	});
});
