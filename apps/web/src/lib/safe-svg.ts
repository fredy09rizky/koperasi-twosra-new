/**
 * Sanitasi SVG QR dari server.
 * Satu-satunya tempat `dangerouslySetInnerHTML` diizinkan (lihat AGENTS.md):
 * string wajib diawali `<svg` dan bukan markup lain.
 */
export function sanitizeQrSvg(value: string | null | undefined): string | null {
	if (!value) return null;
	const trimmed = value.trim();
	if (!trimmed.toLowerCase().startsWith('<svg')) return null;
	if (trimmed.toLowerCase().includes('<script')) return null;
	return trimmed;
}
