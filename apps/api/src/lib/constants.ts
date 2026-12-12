/** Konstanta internal backend yang tidak termasuk domain bersama. */

/** Batas unggahan ulang bukti bayar per pesanan. */
export const PROOF_MAX_ATTEMPTS = 5;

/** Masa berlaku pesanan setelah bukti diunggah (jam). */
export const PROOF_EXPIRY_HOURS = 24;

/** Retensi audit log (hari). */
export const AUDIT_RETENTION_DAYS = 90;

/** Batas ukuran sumber gambar eksternal yang boleh dioptimasi (byte). */
export const IMAGE_OPTIMIZE_MAX_SOURCE_BYTES = 5 * 1024 * 1024;

/** Domain default untuk optimasi gambar eksternal. */
export const DEFAULT_IMAGE_ALLOWED_DOMAINS = ['images.pexels.com', 'i.ibb.co'] as const;

/**
 * Konfigurasi rate limit (docs/API.md §8).
 * Namespace baca memakai kunci gabungan IP + token pesanan agar siswa yang berbagi
 * satu IP NAT sekolah tidak saling mengunci; namespace tulis/administratif per IP.
 */
export const RATE_LIMITS = {
	'order-create': { limit: 60, windowSeconds: 600 },
	'proof-upload': { limit: 30, windowSeconds: 600 },
	'admin-login': { limit: 8, windowSeconds: 900 },
	'order-read': { limit: 120, windowSeconds: 600 },
	'verify-read': { limit: 120, windowSeconds: 600 },
	'admin-mutate': { limit: 240, windowSeconds: 600 },
	'image-optimize': { limit: 60, windowSeconds: 600 }
} as const;

export type RateLimitNamespace = keyof typeof RATE_LIMITS;

/** Masa berlaku JWT sesi admin (detik). */
export const ADMIN_SESSION_SECONDS = 60 * 60;

/** Nama cookie sesi admin. */
export const ADMIN_COOKIE_NAME = 'twosra_admin';
