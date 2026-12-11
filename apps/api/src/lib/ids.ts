import { ORDER_ID_PATTERN, todayWib } from '@koperasi/shared';
import { randomAlphanumeric, randomHex, randomToken } from './crypto';

/** ID pesanan format `ORD-YYYYMMDD-XXXXXX` dengan tanggal WIB. */
export function generateOrderId(now: Date = new Date()): string {
	const datePart = todayWib(now).replace(/-/g, '');
	const id = `ORD-${datePart}-${randomAlphanumeric(6)}`;
	if (!ORDER_ID_PATTERN.test(id)) {
		throw new Error('Gagal membuat ID pesanan yang valid');
	}
	return id;
}

/** Token rahasia untuk siswa membuka pesanannya tanpa login. */
export function generateLookupToken(): string {
	return randomToken(24);
}

/** Token publik untuk halaman verifikasi (tidak mengekspos data sensitif). */
export function generateVerificationToken(): string {
	return randomToken(18);
}

/** ID sesi admin yang disimpan di JWT & `admin_users.active_session_id`. */
export function generateSessionId(): string {
	return randomHex(16);
}

/** Suffix acak untuk nama objek R2. */
export function generateObjectSuffix(): string {
	return randomHex(6);
}
