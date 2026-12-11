import type { PublicVerificationDto } from '@koperasi/shared';
import { getOrderByVerificationToken, getOrderItems } from '../db/orders';
import { buildPublicVerification } from './orders';
import { failure, type ServiceResult } from './result';

/**
 * Verifikasi publik berdasarkan token pada struk/QR.
 * Tidak pernah mengekspos nomor WA, token lain, atau data internal.
 */
export async function verifyByToken(
	db: D1Database,
	verificationToken: string
): Promise<ServiceResult<PublicVerificationDto>> {
	const order = await getOrderByVerificationToken(db, verificationToken);
	if (!order) {
		return failure(404, 'NOT_FOUND', 'Data pesanan tidak ditemukan atau tautan verifikasi tidak valid.');
	}
	const items = await getOrderItems(db, order.id);
	return { ok: true, data: buildPublicVerification(order, items) };
}
