import {
	formatRupiah,
	getPickupSlot,
	type AdminOrderDetailDto,
	type ApprovePaymentInput,
	type RejectPaymentInput
} from '@koperasi/shared';
import type { Bindings } from '../types';
import { createLogger } from '../lib/logger';
import { nowSql, sqlToIso } from '../lib/time';
import type { TelegramNotifier } from '../lib/telegram';
import { notifyPaymentDecision } from '../lib/telegram';
import { insertAuditLog } from '../db/audit';
import { getOrderById, getOrderItems, getPaymentReviews, type OrderRow } from '../db/orders';
import { insertReviewStmt } from '../db/reviews';
import { consumeProductStockStmt, consumeReservationsStmt } from '../db/reservations';
import { buildAdminDetail } from './orders';
import { failure, type ServiceResult } from './result';

export type ReviewActionParams = {
	db: D1Database;
	env: Bindings;
	orderId: string;
	adminUsername: string;
	ip: string;
	notify: TelegramNotifier;
	now?: Date;
};

async function writeAudit(
	db: D1Database,
	actor: string,
	action: string,
	target: string,
	detail: string,
	ip: string,
	nowText: string
): Promise<void> {
	try {
		await insertAuditLog(db, { actor, action, target, detail, ip, nowSql: nowText });
	} catch {
		// Audit tidak boleh menggagalkan aksi utama.
	}
}

function decisionMessage(
	notify: TelegramNotifier,
	action: 'APPROVE' | 'REJECT',
	order: OrderRow,
	items: readonly { product_name: string; quantity: number; line_total: number }[],
	adminUsername: string,
	detail: { verifiedAmount?: number; reason?: string; note?: string }
): void {
	notifyPaymentDecision(
		notify,
		action,
		{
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
		},
		adminUsername,
		detail
	);
}

/** Setujui pembayaran: batch terlindungi CAS, potong stok, konsumsi reservasi, audit review. */
export async function approveOrder(
	params: ReviewActionParams & { input: ApprovePaymentInput }
): Promise<ServiceResult<AdminOrderDetailDto>> {
	const { db, orderId, adminUsername, input, notify, ip } = params;
	const logger = createLogger(params.env);
	const now = params.now ?? new Date();
	const nowText = nowSql(now);

	const order = await getOrderById(db, orderId);
	if (!order) return failure(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	if (order.status !== 'MENUNGGU_VERIFIKASI') {
		return failure(409, 'CONFLICT', 'Pesanan ini tidak sedang menunggu verifikasi.');
	}

	const total = Number(order.total_amount);
	const verifiedAmount = Number(input.verified_amount);
	if (verifiedAmount !== total && input.override_mismatch !== true) {
		return failure(
			409,
			'AMOUNT_MISMATCH',
			`Nominal diterima ${formatRupiah(verifiedAmount)} berbeda dengan tagihan ${formatRupiah(total)}. Centang override bila tetap disetujui.`
		);
	}

	const items = await getOrderItems(db, orderId);
	const results = await db.batch([
		insertReviewStmt(db, {
			orderId,
			adminUsername,
			action: 'APPROVE',
			verifiedAmount,
			note: input.note ?? null,
			nowSql: nowText
		}),
		db
			.prepare(
				`UPDATE orders SET status = 'DIBAYAR', paid_at = ?, reviewed_by = ?, reviewed_at = ?,
				 	verified_amount = ?, rejection_reason = NULL, updated_at = ?
				 WHERE id = ? AND status = 'MENUNGGU_VERIFIKASI'`
			)
			.bind(nowText, adminUsername, nowText, verifiedAmount, nowText, orderId),
		...items.map((item) =>
			consumeProductStockStmt(db, orderId, item.product_code, Number(item.quantity), nowText)
		),
		consumeReservationsStmt(db, orderId, nowText)
	]);

	if (Number(results[0]?.meta.changes ?? 0) === 0) {
		return failure(409, 'CONFLICT', 'Pesanan sudah diproses admin lain atau statusnya berubah.');
	}

	const stockUpdates = results.slice(2, 2 + items.length);
	const failedStock = items.filter((_item, index) => Number(stockUpdates[index]?.meta.changes ?? 0) !== 1);
	if (failedStock.length > 0) {
		// Batch sudah ter-commit sehingga pesanan tetap DIBAYAR. Jangan diam: stok fisik
		// belum berkurang dan admin harus tahu untuk mengoreksi secara manual.
		const codes = failedStock.map((item) => item.product_code).join(', ');
		logger.error('Sebagian stok gagal dipotong saat approve', { orderId, products: codes });
		notify('Security', 'Stok gagal dipotong saat approve', [
			`Pesanan: ${orderId}`,
			`Produk: ${codes}`,
			'Aksi: pesanan sudah DIBAYAR; koreksi stok fisik produk tersebut secara manual.'
		]);
		await writeAudit(
			db,
			adminUsername,
			'ORDER_APPROVE_STOCK_MISMATCH',
			orderId,
			`products=${codes}`,
			ip,
			nowText
		);
	}

	await writeAudit(db, adminUsername, 'ORDER_APPROVE', orderId, `verified=${verifiedAmount}`, ip, nowText);
	const [freshItems, reviews, freshOrder] = await Promise.all([
		getOrderItems(db, orderId),
		getPaymentReviews(db, orderId),
		getOrderById(db, orderId)
	]);
	const updated = freshOrder ?? order;
	decisionMessage(notify, 'APPROVE', updated, freshItems, adminUsername, {
		verifiedAmount,
		note: input.note
	});
	return { ok: true, data: buildAdminDetail(updated, freshItems, reviews) };
}

/** Tolak pembayaran: status DITOLAK, reservasi tetap RESERVED agar bisa unggah ulang. */
export async function rejectOrder(
	params: ReviewActionParams & { input: RejectPaymentInput }
): Promise<ServiceResult<AdminOrderDetailDto>> {
	const { db, orderId, adminUsername, input, notify, ip } = params;
	const now = params.now ?? new Date();
	const nowText = nowSql(now);

	const order = await getOrderById(db, orderId);
	if (!order) return failure(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	if (order.status !== 'MENUNGGU_VERIFIKASI') {
		return failure(409, 'CONFLICT', 'Pesanan ini tidak sedang menunggu verifikasi.');
	}

	const results = await db.batch([
		insertReviewStmt(db, {
			orderId,
			adminUsername,
			action: 'REJECT',
			verifiedAmount: null,
			note: input.note ?? null,
			nowSql: nowText
		}),
		db
			.prepare(
				`UPDATE orders SET status = 'DITOLAK', rejection_reason = ?, reviewed_by = ?,
				 	reviewed_at = ?, verified_amount = NULL, updated_at = ?
				 WHERE id = ? AND status = 'MENUNGGU_VERIFIKASI'`
			)
			.bind(input.reason, adminUsername, nowText, nowText, orderId)
	]);

	if (Number(results[0]?.meta.changes ?? 0) === 0) {
		return failure(409, 'CONFLICT', 'Pesanan sudah diproses admin lain atau statusnya berubah.');
	}

	await writeAudit(db, adminUsername, 'ORDER_REJECT', orderId, `reason=${input.reason}`, ip, nowText);
	const [items, reviews, freshOrder] = await Promise.all([
		getOrderItems(db, orderId),
		getPaymentReviews(db, orderId),
		getOrderById(db, orderId)
	]);
	const updated = freshOrder ?? order;
	decisionMessage(notify, 'REJECT', updated, items, adminUsername, {
		reason: input.reason,
		note: input.note
	});
	return { ok: true, data: buildAdminDetail(updated, items, reviews) };
}

/** Tandai pesanan sudah diambil. Satu arah, hanya dari admin, tanpa notifikasi rutin. */
export async function pickupOrder(params: ReviewActionParams): Promise<ServiceResult<AdminOrderDetailDto>> {
	const { db, orderId, adminUsername, ip } = params;
	const now = params.now ?? new Date();
	const nowText = nowSql(now);

	const order = await getOrderById(db, orderId);
	if (!order) return failure(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');

	const result = await db
		.prepare(
			`UPDATE orders SET pickup_status = 'SUDAH_DIAMBIL', picked_up_at = ?, updated_at = ?
			 WHERE id = ? AND status = 'DIBAYAR' AND pickup_status = 'BELUM_DIAMBIL'`
		)
		.bind(nowText, nowText, orderId)
		.run();

	if (Number(result.meta.changes ?? 0) !== 1) {
		return failure(
			409,
			'INVALID_ORDER_STATUS',
			'Pesanan hanya bisa ditandai diambil dari status DIBAYAR dan belum diambil.'
		);
	}

	await writeAudit(db, adminUsername, 'ORDER_PICKUP', orderId, 'picked_up', ip, nowText);
	const [items, reviews, freshOrder] = await Promise.all([
		getOrderItems(db, orderId),
		getPaymentReviews(db, orderId),
		getOrderById(db, orderId)
	]);
	return { ok: true, data: buildAdminDetail(freshOrder ?? order, items, reviews) };
}
