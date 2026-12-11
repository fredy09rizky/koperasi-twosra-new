import { LIMITS } from '@koperasi/shared';
import { randomInt } from '../lib/crypto';

/** Deteksi bentrok index unik parsial `orders.total_amount` (jaring terakhir). */
export function isTotalAmountCollision(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error);
	return (
		/UNIQUE constraint failed: orders\.total_amount/i.test(message) ||
		/idx_orders_active_total_unique/i.test(message)
	);
}

/** Bentrok identitas pesanan (ID/token) juga layak diulang dengan nilai acak baru. */
export function isRetryableOrderInsertCollision(error: unknown): boolean {
	if (isTotalAmountCollision(error)) return true;
	const message = error instanceof Error ? error.message : String(error);
	return /UNIQUE constraint failed: orders\.(id|lookup_token|verification_token)/i.test(message);
}

/**
 * Pilih kode unik acak 1..99 yang menghasilkan total belum dipakai pesanan aktif.
 * `null` berarti seluruh 99 kemungkinan sudah terpakai.
 */
export function allocateUniqueCode(subtotal: number, usedTotals: readonly number[]): number | null {
	const used = new Set(usedTotals);
	const available: number[] = [];
	for (let code = LIMITS.UNIQUE_CODE_MIN; code <= LIMITS.UNIQUE_CODE_MAX; code += 1) {
		if (!used.has(subtotal + code)) available.push(code);
	}
	if (available.length === 0) return null;
	const picked = available[randomInt(0, available.length - 1)];
	return picked ?? null;
}
