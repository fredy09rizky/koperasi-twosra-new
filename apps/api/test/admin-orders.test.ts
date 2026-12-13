import { describe, expect, it, vi } from 'vitest';
import type { Bindings } from '../src/types';
import type { OrderItemRow, OrderRow } from '../src/db/orders';
import { extendReservationsStmt, reserveStockStmt } from '../src/db/reservations';
import { approveOrder, pickupOrder, rejectOrder } from '../src/services/admin-orders';
import { makeOrderItemRow, makeOrderRow } from './test-fixtures';

const ENV = { ENVIRONMENT: 'test', JWT_SECRET: 'x'.repeat(40) } as Bindings;

type Captured = { sql: string; params: unknown[] };

type FakeOptions = {
	order?: OrderRow | null;
	items?: OrderItemRow[];
	/** Hasil `meta.changes` untuk statement ke-0 (insert review). */
	reviewChanges?: number;
	/** Hasil `meta.changes` untuk tiap potong stok (index per item). */
	stockChanges?: number[];
	/** Hasil `meta.changes` untuk `run()` (dipakai pickupOrder). */
	runChanges?: number;
};

/**
 * D1 palsu yang merekam SQL/parameter dan mengembalikan `meta.changes` yang bisa
 * diatur per posisi batch, cukup untuk menguji kontrak urutan & guard CAS.
 */
function createFakeDb(options: FakeOptions = {}): {
	db: D1Database;
	captured: Captured[];
	batchSql: string[];
} {
	const captured: Captured[] = [];
	const batchSql: string[] = [];
	const items = options.items ?? [makeOrderItemRow()];

	const db = {
		prepare(sql: string) {
			const record: Captured = { sql, params: [] };
			captured.push(record);
			const statement: Record<string, unknown> = {
				sql,
				bind(...params: unknown[]) {
					record.params = params;
					return statement;
				},
				async first() {
					if (sql.includes('FROM orders')) return options.order ?? null;
					return null;
				},
				async all() {
					if (sql.includes('FROM order_items')) return { results: items, meta: { changes: 0 } };
					if (sql.includes('FROM payment_reviews')) return { results: [], meta: { changes: 0 } };
					return { results: [], meta: { changes: 0 } };
				},
				async run() {
					return { results: [], meta: { changes: options.runChanges ?? 1 } };
				}
			};
			return statement;
		},
		async batch(statements: { sql?: string }[]) {
			batchSql.length = 0;
			for (const statement of statements) {
				batchSql.push(
					String(statement.sql ?? '')
						.replace(/\s+/g, ' ')
						.trim()
				);
			}
			return statements.map((_statement, index) => {
				if (index === 0) return { meta: { changes: options.reviewChanges ?? 1 } };
				if (index === 1) return { meta: { changes: 1 } };
				if (index < 2 + items.length) {
					return { meta: { changes: options.stockChanges?.[index - 2] ?? 1 } };
				}
				return { meta: { changes: 1 } };
			});
		}
	} as unknown as D1Database;

	return { db, captured, batchSql };
}

function approveParams(db: D1Database, order: OrderRow, notify = vi.fn(), verified = 25037) {
	return {
		db,
		env: ENV,
		orderId: order.id,
		adminUsername: 'admin',
		ip: '1.2.3.4',
		notify,
		input: { verified_amount: verified }
	};
}

describe('approveOrder — kontrak batch & compare-and-set', () => {
	it('menjalankan urutan insert review → CAS order → potong stok → konsumsi reservasi', async () => {
		const order = makeOrderRow({ status: 'MENUNGGU_VERIFIKASI', total_amount: 25037 });
		const { db, batchSql } = createFakeDb({ order });

		const result = await approveOrder(approveParams(db, order));

		expect(result.ok).toBe(true);
		expect(batchSql[0]).toContain('INSERT INTO payment_reviews');
		expect(batchSql[0]).toContain("status = 'MENUNGGU_VERIFIKASI'");
		expect(batchSql[1]).toContain("UPDATE orders SET status = 'DIBAYAR'");
		expect(batchSql[1]).toContain("WHERE id = ? AND status = 'MENUNGGU_VERIFIKASI'");
		expect(batchSql[2]).toContain('UPDATE products SET stock = stock - ?');
		expect(batchSql.at(-1)).toContain("UPDATE stock_reservations SET status = 'CONSUMED'");
	});

	it('mengembalikan 409 bila insert review tidak berubah (aksi ganda) tanpa alert', async () => {
		const order = makeOrderRow({ status: 'MENUNGGU_VERIFIKASI' });
		const { db } = createFakeDb({ order, reviewChanges: 0 });
		const notify = vi.fn();

		const result = await approveOrder(approveParams(db, order, notify));

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(409);
			expect(result.code).toBe('CONFLICT');
		}
		expect(notify).not.toHaveBeenCalled();
	});

	it('memberi alert Security + audit bila potong stok gagal setelah batch ter-commit', async () => {
		const order = makeOrderRow({ status: 'MENUNGGU_VERIFIKASI' });
		const { db, captured } = createFakeDb({ order, stockChanges: [0] });
		const notify = vi.fn();

		const result = await approveOrder(approveParams(db, order, notify));

		expect(result.ok).toBe(true);
		expect(notify).toHaveBeenCalledWith(
			'Security',
			'Stok gagal dipotong saat approve',
			expect.any(Array)
		);
		const auditActions = captured
			.filter((entry) => entry.sql.includes('INSERT INTO audit_logs'))
			.map((entry) => String(entry.params[1] ?? ''));
		expect(auditActions).toContain('ORDER_APPROVE_STOCK_MISMATCH');
	});

	it('menolak approve bila status bukan MENUNGGU_VERIFIKASI', async () => {
		const order = makeOrderRow({ status: 'DIBAYAR' });
		const { db } = createFakeDb({ order });

		const result = await approveOrder(approveParams(db, order));

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.status).toBe(409);
	});

	it('menolak approve bila nominal beda dan override tidak dicentang', async () => {
		const order = makeOrderRow({ status: 'MENUNGGU_VERIFIKASI', total_amount: 25037 });
		const { db } = createFakeDb({ order });

		const result = await approveOrder(approveParams(db, order, vi.fn(), 20000));

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(409);
			expect(result.code).toBe('AMOUNT_MISMATCH');
		}
	});
});

describe('rejectOrder & pickupOrder — compare-and-set', () => {
	it('reject memakai CAS dan tidak melepas reservasi', async () => {
		const order = makeOrderRow({ status: 'MENUNGGU_VERIFIKASI' });
		const { db, batchSql } = createFakeDb({ order });

		const result = await rejectOrder({
			db,
			env: ENV,
			orderId: order.id,
			adminUsername: 'admin',
			ip: '1.2.3.4',
			notify: vi.fn(),
			input: { reason: 'bukti buram' }
		});

		expect(result.ok).toBe(true);
		expect(batchSql[1]).toContain("UPDATE orders SET status = 'DITOLAK'");
		expect(batchSql.join('\n')).not.toContain("status = 'RELEASED'");
	});

	it('pickup mengembalikan 409 bila tidak ada baris yang berubah', async () => {
		const order = makeOrderRow({ status: 'DIBAYAR' });
		const { db } = createFakeDb({ order, runChanges: 0 });

		const result = await pickupOrder({
			db,
			env: ENV,
			orderId: order.id,
			adminUsername: 'admin',
			ip: '1.2.3.4',
			notify: vi.fn()
		});

		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.status).toBe(409);
	});
});

describe('guard SQL reservasi stok', () => {
	it('reserveStockStmt hanya menyisipkan bila stok tersedia mencukupi', () => {
		const { db, captured } = createFakeDb();
		reserveStockStmt(
			db,
			{
				orderId: 'ORD-1',
				productId: 1,
				productCode: 'P001',
				quantity: 2,
				expiresAt: '2026-12-13 00:00:00'
			},
			'2026-12-12 00:00:00'
		);

		const sql = captured[0]?.sql ?? '';
		expect(sql).toContain("status = 'RESERVED'");
		expect(sql).toContain('expires_at > ?');
		expect(sql).toContain('WHERE (');
	});

	it('extendReservationsStmt dijaga status pesanan & expires_at yang sama', () => {
		const { db, captured } = createFakeDb();
		extendReservationsStmt(db, 'ORD-1', '2026-12-13 00:00:00');

		const sql = captured[0]?.sql ?? '';
		expect(sql).toContain("o.status = 'MENUNGGU_VERIFIKASI'");
		expect(sql).toContain('o.expires_at = ?');
		expect(captured[0]?.params).toEqual(['2026-12-13 00:00:00', 'ORD-1', 'ORD-1', '2026-12-13 00:00:00']);
	});
});
