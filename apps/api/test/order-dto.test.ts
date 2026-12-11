import { describe, expect, it } from 'vitest';
import type { OrderItemRow, OrderRow, PaymentReviewRow } from '../src/db/orders';
import { buildAdminDetail, buildStudentOrder, canCancel, canUploadProof } from '../src/services/orders';

const NOW = new Date('2026-12-12T02:17:34.000Z');

function makeOrder(overrides: Partial<OrderRow> = {}): OrderRow {
	return {
		id: 'ORD-20261212-AB12CD',
		lookup_token: 'lookup-token-rahasia',
		verification_token: 'verification-token-publik',
		customer_name: 'Ahmad Fauzi',
		customer_class: 'XI TKJ',
		wa_number: '081234567890',
		pickup_date: '2026-12-13',
		pickup_slot: 'ISTIRAHAT_1',
		subtotal: 25000,
		unique_code: 37,
		total_amount: 25037,
		status: 'MENUNGGU_PEMBAYARAN',
		qris_payload: '000201...',
		qris_generated_at: '2026-12-12 02:17:34',
		proof_object_key: null,
		proof_content_type: null,
		proof_size: null,
		proof_sha256: null,
		proof_attempts: 0,
		proof_uploaded_at: null,
		verified_amount: null,
		rejection_reason: null,
		pickup_status: 'BELUM_DIAMBIL',
		picked_up_at: null,
		expires_at: '2026-12-12 04:17:34',
		paid_at: null,
		reviewed_by: null,
		reviewed_at: null,
		created_at: '2026-12-12 02:17:34',
		updated_at: '2026-12-12 02:17:34',
		...overrides
	};
}

function item(overrides: Partial<OrderItemRow> = {}): OrderItemRow {
	return {
		order_id: 'ORD-20261212-AB12CD',
		product_id: 1,
		product_code: 'P001',
		product_name: 'Pulpen',
		unit_price: 3000,
		quantity: 2,
		line_total: 6000,
		...overrides
	};
}

function review(overrides: Partial<PaymentReviewRow> = {}): PaymentReviewRow {
	return {
		id: 1,
		order_id: 'ORD-20261212-AB12CD',
		admin_username: 'admin',
		action: 'APPROVE',
		verified_amount: 25037,
		note: null,
		created_at: '2026-12-12 03:00:00',
		...overrides
	};
}

describe('DTO pesanan', () => {
	it('menyertakan verification_token dan label slot pengambilan', () => {
		const dto = buildStudentOrder(makeOrder(), [item()], [], NOW);
		expect(dto.verification_token).toBe('verification-token-publik');
		expect(dto.lookup_token).toBe('lookup-token-rahasia');
		expect(dto.pickup_slot_label).toBe('Istirahat 1');
		expect(dto.pickup_slot_time).toBe('09:30 – 09:45');
		expect(dto.created_at).toBe('2026-12-12T02:17:34.000Z');
		expect(dto.items).toHaveLength(1);
		// Builder generik tidak mengisi payment; route siswa yang mengisinya.
		expect(dto.payment).toBeNull();
	});

	it('menghitung can_upload_proof & can_cancel dari status, waktu, dan percobaan', () => {
		expect(canUploadProof(makeOrder(), NOW)).toBe(true);
		expect(canCancel(makeOrder())).toBe(true);

		expect(canUploadProof(makeOrder({ expires_at: '2026-12-12 01:00:00' }), NOW)).toBe(false);
		expect(canUploadProof(makeOrder({ proof_attempts: 5 }), NOW)).toBe(false);
		expect(canUploadProof(makeOrder({ status: 'MENUNGGU_VERIFIKASI' }), NOW)).toBe(false);
		expect(canUploadProof(makeOrder({ status: 'DITOLAK' }), NOW)).toBe(true);

		expect(canCancel(makeOrder({ proof_uploaded_at: '2026-12-12 02:30:00' }))).toBe(false);
	});

	it('menurunkan riwayat status dari kolom waktu dan review', () => {
		const approved = makeOrder({
			status: 'DIBAYAR',
			proof_uploaded_at: '2026-12-12 02:40:00',
			paid_at: '2026-12-12 03:00:00'
		});
		const history = buildStudentOrder(approved, [item()], [review()], NOW).history;
		expect(history.map((entry) => entry.status)).toEqual([
			'MENUNGGU_PEMBAYARAN',
			'MENUNGGU_VERIFIKASI',
			'DIBAYAR'
		]);

		const rejected = makeOrder({
			status: 'DITOLAK',
			proof_uploaded_at: '2026-12-12 02:40:00',
			rejection_reason: 'Nominal kurang'
		});
		const rejectedHistory = buildStudentOrder(
			rejected,
			[item()],
			[review({ action: 'REJECT', verified_amount: null, note: 'Nominal kurang' })],
			NOW
		).history;
		expect(rejectedHistory.map((entry) => entry.status)).toContain('DITOLAK');
	});

	it('admin detail menyertakan WA, has_proof, reviews, dan proof_url', () => {
		const detail = buildAdminDetail(
			makeOrder({
				status: 'MENUNGGU_VERIFIKASI',
				proof_object_key: 'proofs/ORD-20261212-AB12CD/1-abc.jpg',
				proof_uploaded_at: '2026-12-12 02:40:00'
			}),
			[item()],
			[review({ action: 'REJECT', verified_amount: null })]
		);
		expect(detail.wa_number).toBe('081234567890');
		expect(detail.has_proof).toBe(true);
		expect(detail.proof_url).toBe('/api/admin/orders/ORD-20261212-AB12CD/proof');
		expect(detail.reviews).toHaveLength(1);
		expect(detail.verification_token).toBe('verification-token-publik');
		expect(detail.payment).toBeNull();
	});

	it('riwayat tetap lengkap di daftar admin tanpa memuat reviews', () => {
		const summary = buildAdminDetail(
			makeOrder({
				status: 'DIBAYAR',
				paid_at: '2026-12-12 03:00:00',
				reviewed_at: '2026-12-12 03:00:00'
			}),
			[item()],
			[]
		);
		expect(summary.history.map((entry) => entry.status)).toContain('DIBAYAR');
	});
});
