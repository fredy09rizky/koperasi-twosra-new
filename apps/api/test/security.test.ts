import { describe, expect, it } from 'vitest';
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
