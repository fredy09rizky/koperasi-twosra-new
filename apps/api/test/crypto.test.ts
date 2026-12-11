import { describe, expect, it } from 'vitest';
import {
	base64UrlToBytes,
	bytesToBase64Url,
	hashPassword,
	maskSecret,
	randomInt,
	randomToken,
	sha256Hex,
	timingSafeEqual,
	verifyPassword
} from '../src/lib/crypto';

describe('crypto', () => {
	it('menghitung SHA-256 vektor uji "abc"', async () => {
		expect(await sha256Hex('abc')).toBe(
			'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
		);
	});

	it('menghasilkan hash password dengan format yang disepakati', async () => {
		const hash = await hashPassword('Rahasia12345');
		const parts = hash.split('$');
		expect(parts).toHaveLength(5);
		expect(parts[0]).toBe('pbkdf2');
		expect(parts[1]).toBe('sha256');
		expect(parts[2]).toBe('100000');
		expect(base64UrlToBytes(parts[3] ?? '').length).toBe(16);
		expect(base64UrlToBytes(parts[4] ?? '').length).toBe(32);
	});

	it('memverifikasi password yang benar dan menolak yang salah', async () => {
		const hash = await hashPassword('Rahasia12345');
		expect(await verifyPassword('Rahasia12345', hash)).toBe(true);
		expect(await verifyPassword('Rahasia12346', hash)).toBe(false);
		expect(await verifyPassword('Rahasia12345', `${hash}tamper`)).toBe(false);
		expect(await verifyPassword('Rahasia12345', 'bukan-hash')).toBe(false);
		expect(await verifyPassword('Rahasia12345', 'pbkdf2$sha256$200000$abc$def')).toBe(false);
	});

	it('salt acak membuat hash berbeda untuk password yang sama', async () => {
		const first = await hashPassword('Sama12345');
		const second = await hashPassword('Sama12345');
		expect(first).not.toBe(second);
	});

	it('token acak URL-safe dan unik', () => {
		const first = randomToken(24);
		const second = randomToken(24);
		expect(first).not.toBe(second);
		expect(first).toMatch(/^[A-Za-z0-9_-]+$/);
	});

	it('randomInt selalu di dalam rentang inklusif', () => {
		for (let attempt = 0; attempt < 500; attempt += 1) {
			const value = randomInt(1, 99);
			expect(value).toBeGreaterThanOrEqual(1);
			expect(value).toBeLessThanOrEqual(99);
		}
	});

	it('perbandingan constant-time hanya benar untuk isi yang sama', () => {
		expect(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3]))).toBe(true);
		expect(timingSafeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4]))).toBe(false);
		expect(timingSafeEqual(new Uint8Array([1]), new Uint8Array([1, 2]))).toBe(false);
	});

	it('base64url bolak-balik tanpa padding', () => {
		const bytes = new Uint8Array([0, 1, 2, 250, 251, 255]);
		const encoded = bytesToBase64Url(bytes);
		expect(encoded).not.toContain('=');
		expect(Array.from(base64UrlToBytes(encoded))).toEqual(Array.from(bytes));
	});

	it('masking rahasia tidak membocorkan isi penuh', () => {
		expect(maskSecret('abcdefghijklmnop')).toBe('abcd...mnop');
		expect(maskSecret('pendek')).toBe('***');
		expect(maskSecret('')).toBe('-');
	});
});
