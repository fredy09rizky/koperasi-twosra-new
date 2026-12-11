/**
 * Simpan token pesanan terakhir agar halaman /lacak bisa mengisi otomatis.
 * Instruksi pembayaran (QRIS) sekarang datang dari `GET /api/orders/:token`
 * (`order.payment`), jadi tidak perlu cache pembayaran terpisah lagi.
 */
import type { StudentOrderDto } from '@koperasi/shared';
import { readString, storageKeys, writeString } from './storage';

export function saveLastOrder(order: StudentOrderDto): void {
	writeString(storageKeys.lastOrderToken, order.lookup_token);
}

export function readLastOrderToken(): string | null {
	const token = readString(storageKeys.lastOrderToken);
	return token && token.length > 0 ? token : null;
}
