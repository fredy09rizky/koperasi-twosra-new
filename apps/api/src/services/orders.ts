import { getPickupSlot } from '@koperasi/shared';
import type {
	AdminOrderDetailDto,
	AdminOrderSummaryDto,
	OrderItemDto,
	OrderStatusHistoryDto,
	PaymentInstructionDto,
	PaymentReviewDto,
	PublicVerificationDto,
	StudentOrderDto
} from '@koperasi/shared';
import { renderQrSvg } from '@koperasi/qris';
import type { OrderItemRow, OrderRow, PaymentReviewRow } from '../db/orders';
import { PROOF_MAX_ATTEMPTS } from '../lib/constants';
import { sqlToIso } from '../lib/time';

const UPLOADABLE_STATUSES = new Set(['MENUNGGU_PEMBAYARAN', 'DITOLAK']);

export function toOrderItemDto(row: OrderItemRow): OrderItemDto {
	return {
		product_code: row.product_code,
		product_name: row.product_name,
		unit_price: Number(row.unit_price),
		quantity: Number(row.quantity),
		line_total: Number(row.line_total)
	};
}

export function toPaymentReviewDto(row: PaymentReviewRow): PaymentReviewDto {
	return {
		id: Number(row.id),
		action: row.action,
		admin_username: row.admin_username,
		verified_amount: row.verified_amount === null ? null : Number(row.verified_amount),
		note: row.note,
		created_at: sqlToIso(row.created_at) ?? row.created_at
	};
}

function slotOf(order: OrderRow): { label: string; time: string } {
	const slot = getPickupSlot(order.pickup_slot);
	return { label: slot?.label ?? order.pickup_slot, time: slot?.time ?? '' };
}

export function canUploadProof(order: OrderRow, now: Date = new Date()): boolean {
	if (!UPLOADABLE_STATUSES.has(order.status)) return false;
	if (Number(order.proof_attempts) >= PROOF_MAX_ATTEMPTS) return false;
	const expiresIso = sqlToIso(order.expires_at);
	return expiresIso !== null && new Date(expiresIso).getTime() > now.getTime();
}

export function canCancel(order: OrderRow): boolean {
	return order.status === 'MENUNGGU_PEMBAYARAN' && !order.proof_uploaded_at;
}

/** Riwayat status diturunkan dari kolom waktu + payment_reviews (tanpa tabel tambahan). */
export function buildStatusHistory(
	order: OrderRow,
	reviews: readonly PaymentReviewRow[]
): OrderStatusHistoryDto[] {
	const history: OrderStatusHistoryDto[] = [];
	const createdIso = sqlToIso(order.created_at);
	if (createdIso) history.push({ status: 'MENUNGGU_PEMBAYARAN', at: createdIso });

	const proofIso = sqlToIso(order.proof_uploaded_at);
	if (proofIso && (order.status === 'MENUNGGU_VERIFIKASI' || reviews.length > 0)) {
		history.push({ status: 'MENUNGGU_VERIFIKASI', at: proofIso });
	}

	for (const review of reviews) {
		const at = sqlToIso(review.created_at);
		if (!at) continue;
		history.push({
			status: review.action === 'APPROVE' ? 'DIBAYAR' : 'DITOLAK',
			at,
			note: review.note
		});
	}

	// Fallback untuk daftar admin yang tidak memuat payment_reviews (hindari N+1):
	// turunkan keputusan dari kolom paid_at / reviewed_at.
	const paidIso = sqlToIso(order.paid_at);
	if (paidIso && !reviews.some((review) => review.action === 'APPROVE')) {
		history.push({ status: 'DIBAYAR', at: paidIso });
	}
	const reviewedIso = sqlToIso(order.reviewed_at);
	if (order.status === 'DITOLAK' && reviewedIso && !reviews.some((review) => review.action === 'REJECT')) {
		history.push({ status: 'DITOLAK', at: reviewedIso, note: order.rejection_reason });
	}

	if (order.status === 'DIBATALKAN' || order.status === 'KEDALUWARSA') {
		const at = sqlToIso(order.updated_at) ?? createdIso;
		if (at) history.push({ status: order.status, at });
	}

	return history.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export function buildStudentOrder(
	order: OrderRow,
	items: readonly OrderItemRow[],
	reviews: readonly PaymentReviewRow[],
	now: Date = new Date(),
	payment: PaymentInstructionDto | null = null
): StudentOrderDto {
	const slot = slotOf(order);
	return {
		id: order.id,
		lookup_token: order.lookup_token,
		verification_token: order.verification_token,
		status: order.status,
		pickup_status: order.pickup_status,
		customer_name: order.customer_name,
		customer_class: order.customer_class,
		pickup_date: order.pickup_date,
		pickup_slot: order.pickup_slot,
		pickup_slot_label: slot.label,
		pickup_slot_time: slot.time,
		subtotal: Number(order.subtotal),
		unique_code: Number(order.unique_code),
		total_amount: Number(order.total_amount),
		created_at: sqlToIso(order.created_at) ?? order.created_at,
		expires_at: sqlToIso(order.expires_at) ?? order.expires_at,
		paid_at: sqlToIso(order.paid_at),
		picked_up_at: sqlToIso(order.picked_up_at),
		proof_uploaded_at: sqlToIso(order.proof_uploaded_at),
		rejection_reason: order.rejection_reason,
		can_upload_proof: canUploadProof(order, now),
		can_cancel: canCancel(order),
		payment,
		items: items.map(toOrderItemDto),
		history: buildStatusHistory(order, reviews)
	};
}

/**
 * Bangun ulang instruksi pembayaran dari snapshot `orders.qris_payload`.
 * Hanya untuk pesanan berstatus MENUNGGU_PEMBAYARAN; status lain `null`.
 * QRIS tidak pernah dibocorkan lewat DTO admin (builder admin memakai null).
 */
export function buildPaymentForOrder(
	order: OrderRow,
	merchantName: string | null
): PaymentInstructionDto | null {
	if (order.status !== 'MENUNGGU_PEMBAYARAN') return null;
	const qrisString = String(order.qris_payload ?? '').trim();
	if (!qrisString) return null;

	let qrSvg: string;
	try {
		qrSvg = renderQrSvg(qrisString, { cellSize: 4, margin: 3 });
	} catch {
		// Snapshot QRIS rusak/tidak terbaca: pesanan tetap bisa dilihat tanpa QR.
		return null;
	}

	return {
		qris_string: qrisString,
		qr_svg: qrSvg,
		merchant_name: merchantName,
		amount: Number(order.total_amount),
		unique_code: Number(order.unique_code),
		expires_at: sqlToIso(order.expires_at) ?? order.expires_at
	};
}

export function buildAdminSummary(
	order: OrderRow,
	items: readonly OrderItemRow[],
	reviews: readonly PaymentReviewRow[]
): AdminOrderSummaryDto {
	return {
		...buildStudentOrder(order, items, reviews),
		wa_number: order.wa_number,
		has_proof: Boolean(order.proof_object_key)
	};
}

export function buildAdminDetail(
	order: OrderRow,
	items: readonly OrderItemRow[],
	reviews: readonly PaymentReviewRow[]
): AdminOrderDetailDto {
	return {
		...buildAdminSummary(order, items, reviews),
		reviews: reviews.map(toPaymentReviewDto),
		proof_url: order.proof_object_key ? `/api/admin/orders/${order.id}/proof` : null
	};
}

export function buildPublicVerification(
	order: OrderRow,
	items: readonly OrderItemRow[]
): PublicVerificationDto {
	return {
		valid: true,
		order_id: order.id,
		customer_name: order.customer_name,
		customer_class: order.customer_class,
		status: order.status,
		pickup_status: order.pickup_status,
		total_amount: Number(order.total_amount),
		created_at: sqlToIso(order.created_at) ?? order.created_at,
		paid_at: sqlToIso(order.paid_at),
		picked_up_at: sqlToIso(order.picked_up_at),
		items: items.map(toOrderItemDto)
	};
}
