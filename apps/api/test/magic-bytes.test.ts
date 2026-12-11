import { describe, expect, it } from 'vitest';
import { detectImageType, matchesDeclaredMime } from '../src/lib/magic-bytes';

function bytes(...values: number[]): Uint8Array {
	return new Uint8Array(values);
}

function pngLike(): Uint8Array {
	return bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2);
}

function jpegLike(): Uint8Array {
	return bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 1, 2, 3, 4, 5);
}

function webpLike(): Uint8Array {
	const data = new Uint8Array(16);
	data.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
	data.set([0x24, 0, 0, 0], 4);
	data.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
	return data;
}

describe('magic-bytes', () => {
	it('mendeteksi PNG dari signature', () => {
		expect(detectImageType(pngLike())).toEqual({ mime: 'image/png', ext: 'png' });
	});

	it('mendeteksi JPEG dari marker SOI', () => {
		expect(detectImageType(jpegLike())).toEqual({ mime: 'image/jpeg', ext: 'jpg' });
	});

	it('mendeteksi WEBP dari header RIFF/WEBP', () => {
		expect(detectImageType(webpLike())).toEqual({ mime: 'image/webp', ext: 'webp' });
	});

	it('menolak file yang bukan gambar', () => {
		expect(detectImageType(new TextEncoder().encode('<svg></svg>'))).toBeNull();
		expect(detectImageType(bytes(1, 2, 3))).toBeNull();
	});

	it('magic bytes harus cocok dengan MIME yang diklaim', () => {
		expect(matchesDeclaredMime(pngLike(), 'image/png')).toBe(true);
		expect(matchesDeclaredMime(pngLike(), 'image/jpeg')).toBe(false);
		expect(matchesDeclaredMime(jpegLike(), 'image/jpeg')).toBe(true);
	});
});
