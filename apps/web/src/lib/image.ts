/** Helper URL gambar produk: aset R2 internal dipakai langsung, URL eksternal lewat optimizer. */

const EXTERNAL_IMAGE_PATTERN = /^https?:\/\//i;

export function isExternalImageUrl(value: string | null | undefined): boolean {
	return typeof value === 'string' && EXTERNAL_IMAGE_PATTERN.test(value);
}

/**
 * URL tampilan gambar produk.
 * - `/api/files/...`, `data:`, `blob:` → dikembalikan apa adanya.
 * - `http(s)://...` → `/api/image-optimize` (allowlist + resize + cache Cloudflare).
 */
export function productImageSrc(
	value: string | null | undefined,
	width: number,
	height: number
): string | null {
	if (!value) return null;
	if (!isExternalImageUrl(value)) return value;
	const params = new URLSearchParams({
		url: value,
		width: String(width),
		height: String(height),
		fit: 'cover'
	});
	return `/api/image-optimize?${params.toString()}`;
}
