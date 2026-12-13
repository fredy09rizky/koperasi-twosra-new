import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../src/types';
import { optimizeImage } from '../src/services/image-optimizer';

const ENV = { IMAGE_ALLOWED_DOMAINS: 'images.pexels.com' } as Bindings;
const REQUEST_URL = 'https://koperasi.example.com/api/image-optimize?url=x';
const SOURCE_URL = 'https://images.pexels.com/foto.png';

/** Header PNG minimum (8 byte signature + 4 byte panjang IHDR) agar terbaca magic bytes. */
function pngBytes(): Uint8Array {
	const bytes = new Uint8Array(16);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
	return bytes;
}

function stubFetch(response: () => Response): ReturnType<typeof vi.fn> {
	const mock = vi.fn(async () => response());
	vi.stubGlobal('fetch', mock);
	return mock;
}

function run() {
	return optimizeImage({ env: ENV, requestUrl: REQUEST_URL, rawUrl: SOURCE_URL });
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('image-optimize — validasi isi gambar', () => {
	it('meneruskan gambar PNG valid dan memakai Content-Type hasil deteksi', async () => {
		stubFetch(
			() =>
				new Response(pngBytes(), {
					status: 200,
					headers: { 'content-type': 'image/png' }
				})
		);

		const outcome = await run();

		expect(outcome.ok).toBe(true);
		if (outcome.ok) {
			expect(outcome.response.headers.get('content-type')).toBe('image/png');
			expect(outcome.response.headers.get('cache-control')).toContain('public');
			expect(outcome.response.headers.get('x-content-type-options')).toBeNull();
		}
	});

	it('menolak sumber yang mengaku image/png tetapi isinya bukan gambar', async () => {
		stubFetch(
			() =>
				new Response('bukan gambar sama sekali', {
					status: 200,
					headers: { 'content-type': 'image/png' }
				})
		);

		const outcome = await run();

		expect(outcome.ok).toBe(false);
		if (!outcome.ok) {
			expect(outcome.status).toBe(415);
			expect(outcome.message).toContain('bukan JPG, PNG, atau WebP');
		}
	});

	it('menolak SVG dan tipe non-raster sebelum membaca body', async () => {
		stubFetch(
			() =>
				new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>', {
					status: 200,
					headers: { 'content-type': 'image/svg+xml' }
				})
		);

		const outcome = await run();

		expect(outcome.ok).toBe(false);
		if (!outcome.ok) expect(outcome.status).toBe(415);
	});

	it('menolak redirect (fetch manual) dan domain di luar allowlist', async () => {
		stubFetch(
			() => new Response(null, { status: 302, headers: { location: 'https://evil.test/x.png' } })
		);
		const redirected = await run();
		expect(redirected.ok).toBe(false);
		if (!redirected.ok) expect(redirected.status).toBe(400);

		const blocked = await optimizeImage({
			env: ENV,
			requestUrl: REQUEST_URL,
			rawUrl: 'https://evil.example/foto.png'
		});
		expect(blocked.ok).toBe(false);
		if (!blocked.ok) expect(blocked.status).toBe(403);
	});
});
