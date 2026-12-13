import { getPickupSlot, LIMITS, type UploadProofResultDto } from '@koperasi/shared';
import type { Bindings } from '../types';
import { PROOF_MAX_ATTEMPTS, PROOF_EXPIRY_HOURS } from '../lib/constants';
import { sha256Hex } from '../lib/crypto';
import { addHoursSql, nowSql, sqlToIso } from '../lib/time';
import type { Logger } from '../lib/logger';
import { createLogger } from '../lib/logger';
import type { TelegramNotifier } from '../lib/telegram';
import { notifyDuplicateProof, notifyProofUploaded } from '../lib/telegram';
import {
	findOtherOrderWithProofHash,
	getOrderById,
	getOrderByLookupToken,
	getOrderItems,
	type OrderRow
} from '../db/orders';
import {
	extendReservationsStmt,
	releaseReservationsForExpiredOrderStmt,
	releaseReservationsStmt
} from '../db/reservations';
import { buildProofObjectKey, validateImageUpload } from './images';
import { failure, type ServiceResult } from './result';

type ProofUploadParams = {
	db: D1Database;
	bucket: R2Bucket;
	env: Bindings;
	lookupToken: string;
	file: unknown;
	notify: TelegramNotifier;
	now?: Date;
};

const UPLOADABLE_STATUSES = new Set(['MENUNGGU_PEMBAYARAN', 'DITOLAK']);

function isExpired(order: OrderRow, now: Date): boolean {
	const expiresIso = sqlToIso(order.expires_at);
	return expiresIso === null || new Date(expiresIso).getTime() <= now.getTime();
}

/** Tandai pesanan aktif yang sudah lewat expires_at menjadi KEDALUWARSA + lepas stok. */
async function expireOrderLazily(db: D1Database, order: OrderRow, nowText: string): Promise<void> {
	await db.batch([
		db
			.prepare(
				`UPDATE orders SET status = 'KEDALUWARSA', updated_at = ?
				 WHERE id = ? AND status IN ('MENUNGGU_PEMBAYARAN', 'MENUNGGU_VERIFIKASI', 'DITOLAK')`
			)
			.bind(nowText, order.id),
		releaseReservationsForExpiredOrderStmt(db, order.id, nowText)
	]);
}

async function notifyWithItems(db: D1Database, notify: TelegramNotifier, order: OrderRow): Promise<void> {
	const items = await getOrderItems(db, order.id);
	notifyProofUploaded(notify, {
		id: order.id,
		customerName: order.customer_name,
		customerClass: order.customer_class,
		waNumber: order.wa_number,
		pickupDate: order.pickup_date,
		pickupSlotLabel: getPickupSlot(order.pickup_slot)?.label ?? order.pickup_slot,
		items: items.map((item) => ({
			name: item.product_name,
			quantity: Number(item.quantity),
			lineTotal: Number(item.line_total)
		})),
		subtotal: Number(order.subtotal),
		uniqueCode: Number(order.unique_code),
		totalAmount: Number(order.total_amount),
		createdAtIso: sqlToIso(order.created_at) ?? new Date().toISOString()
	});
}

/** Unggah / ganti bukti bayar (multipart field `proof`). */
export async function uploadProof(params: ProofUploadParams): Promise<ServiceResult<UploadProofResultDto>> {
	const { db, bucket, env, lookupToken, file, notify } = params;
	const logger: Logger = createLogger(env);
	const now = params.now ?? new Date();
	const nowText = nowSql(now);

	const order = await getOrderByLookupToken(db, lookupToken);
	if (!order) return failure(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');

	if (UPLOADABLE_STATUSES.has(order.status) && isExpired(order, now)) {
		await expireOrderLazily(db, order, nowText);
		return failure(
			409,
			'ORDER_EXPIRED',
			'Batas waktu pembayaran sudah habis. Silakan buat pesanan baru.'
		);
	}
	if (!UPLOADABLE_STATUSES.has(order.status)) {
		return failure(409, 'INVALID_ORDER_STATUS', 'Bukti tidak dapat diunggah pada status pesanan ini.');
	}
	if (Number(order.proof_attempts) >= PROOF_MAX_ATTEMPTS) {
		return failure(
			409,
			'CONFLICT',
			`Batas unggah ulang bukti (${PROOF_MAX_ATTEMPTS} kali) sudah tercapai.`
		);
	}

	const validation = await validateImageUpload(file, {
		field: 'proof',
		maxBytes: LIMITS.PROOF_MAX_BYTES,
		code: 'PROOF_INVALID'
	});
	if (!validation.ok) {
		return failure(validation.status, validation.code, validation.message, validation.fieldErrors);
	}

	const sha256 = await sha256Hex(validation.bytes);
	const duplicateOrderId = await findOtherOrderWithProofHash(db, sha256, order.id);
	if (duplicateOrderId) {
		logger.warn('Bukti bayar duplikat antar pesanan', { orderId: order.id, duplicateOrderId });
		notifyDuplicateProof(notify, {
			orderId: order.id,
			otherOrderId: duplicateOrderId,
			sha256Prefix: sha256.slice(0, 12)
		});
	}

	const objectKey = buildProofObjectKey(order.id, validation.ext, now);
	await bucket.put(objectKey, validation.bytes, {
		httpMetadata: { contentType: validation.mime, cacheControl: 'private, no-store' },
		customMetadata: { orderId: order.id, sha256 }
	});

	const newExpiresAt = addHoursSql(now, PROOF_EXPIRY_HOURS);
	// Status pesanan & masa berlaku reservasi diperbarui dalam satu batch agar
	// tidak ada celah stok terlepas saat keduanya semestinya bergerak bersama.
	let updated: D1Result<unknown> | undefined;
	try {
		[updated] = await db.batch([
			db
				.prepare(
					`UPDATE orders SET
						status = 'MENUNGGU_VERIFIKASI',
						proof_object_key = ?, proof_content_type = ?, proof_size = ?, proof_sha256 = ?,
						proof_attempts = proof_attempts + 1, proof_uploaded_at = ?,
						rejection_reason = NULL, expires_at = ?, updated_at = ?
					 WHERE id = ?
					   AND status IN ('MENUNGGU_PEMBAYARAN', 'DITOLAK')
					   AND proof_attempts < ?`
				)
				.bind(
					objectKey,
					validation.mime,
					validation.size,
					sha256,
					nowText,
					newExpiresAt,
					nowText,
					order.id,
					PROOF_MAX_ATTEMPTS
				),
			extendReservationsStmt(db, order.id, newExpiresAt)
		]);
	} catch (error) {
		// Jangan tinggalkan objek R2 yatim bila transaksi DB gagal.
		await bucket.delete(objectKey).catch(() => undefined);
		throw error;
	}

	if (Number(updated?.meta.changes ?? 0) !== 1) {
		await bucket.delete(objectKey).catch(() => undefined);
		return failure(
			409,
			'CONFLICT',
			'Pesanan sudah diproses atau statusnya berubah. Silakan muat ulang halaman.'
		);
	}

	if (order.proof_object_key && order.proof_object_key !== objectKey) {
		await bucket.delete(order.proof_object_key).catch(() => undefined);
	}

	await notifyWithItems(db, notify, order);

	return {
		ok: true,
		data: {
			order_id: order.id,
			status: 'MENUNGGU_VERIFIKASI',
			proof_uploaded_at: sqlToIso(nowText) ?? now.toISOString()
		}
	};
}

export type ProofObject = { object: R2ObjectBody; contentType: string };

/** Ambil objek bukti bayar untuk siswa (wajib token pesanan yang benar). */
export async function getProofObjectForStudent(
	db: D1Database,
	bucket: R2Bucket,
	lookupToken: string
): Promise<ServiceResult<ProofObject>> {
	const order = await getOrderByLookupToken(db, lookupToken);
	if (!order) return failure(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	return readProofObject(bucket, order);
}

/** Ambil objek bukti bayar untuk admin (sesi admin sudah diverifikasi middleware). */
export async function getProofObjectForAdmin(
	db: D1Database,
	bucket: R2Bucket,
	orderId: string
): Promise<ServiceResult<ProofObject>> {
	const order = await getOrderById(db, orderId);
	if (!order) return failure(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	return readProofObject(bucket, order);
}

async function readProofObject(bucket: R2Bucket, order: OrderRow): Promise<ServiceResult<ProofObject>> {
	if (!order.proof_object_key) {
		return failure(404, 'NOT_FOUND', 'Pesanan ini belum memiliki bukti bayar.');
	}
	const object = await bucket.get(order.proof_object_key);
	if (!object) return failure(404, 'NOT_FOUND', 'File bukti bayar tidak ditemukan di penyimpanan.');
	return {
		ok: true,
		data: {
			object,
			contentType:
				order.proof_content_type ?? object.httpMetadata?.contentType ?? 'application/octet-stream'
		}
	};
}

/** Batalkan pesanan: hanya MENUNGGU_PEMBAYARAN dan belum ada bukti. */
export async function cancelOrder(
	db: D1Database,
	lookupToken: string,
	now: Date = new Date()
): Promise<ServiceResult<{ order_id: string; status: 'DIBATALKAN' }>> {
	const order = await getOrderByLookupToken(db, lookupToken);
	if (!order) return failure(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');

	const nowText = nowSql(now);
	const results = await db.batch([
		db
			.prepare(
				`UPDATE orders SET status = 'DIBATALKAN', updated_at = ?
				 WHERE id = ? AND status = 'MENUNGGU_PEMBAYARAN' AND proof_uploaded_at IS NULL`
			)
			.bind(nowText, order.id),
		releaseReservationsStmt(db, order.id, nowText, 'CANCELLED')
	]);

	if (Number(results[0]?.meta.changes ?? 0) !== 1) {
		return failure(
			409,
			'INVALID_ORDER_STATUS',
			'Pesanan tidak dapat dibatalkan karena statusnya sudah berubah.'
		);
	}
	return { ok: true, data: { order_id: order.id, status: 'DIBATALKAN' } };
}
