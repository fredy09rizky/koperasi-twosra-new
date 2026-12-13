/**
 * Sanitasi SVG QR dari server.
 * Satu-satunya tempat `dangerouslySetInnerHTML` diizinkan (lihat AGENTS.md):
 * string wajib diawali `<svg`, dan setiap konstruksi aktif (script, event handler,
 * `foreignObject`, referensi eksternal, `javascript:`) ditolak.
 * Sumbernya internal (encoder QR di `packages/qris`), jadi ini lapisan pertahanan kedua.
 */
const FORBIDDEN_SVG_PATTERN =
	/<script|<style|<foreignObject|<iframe|<image|<use|<a\s|on[a-z]+\s*=|javascript:|data:text\/html/i;

export function sanitizeQrSvg(value: string | null | undefined): string | null {
	if (!value) return null;
	const trimmed = value.trim();
	if (!trimmed.toLowerCase().startsWith('<svg')) return null;
	if (FORBIDDEN_SVG_PATTERN.test(trimmed)) return null;
	return trimmed;
}
