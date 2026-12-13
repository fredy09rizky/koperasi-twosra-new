import type { OrderStatus, PickupStatus } from '@koperasi/shared';

export type OrderRow = {
	id: string;
	lookup_token: string;
	verification_token: string;
	customer_name: string;
	customer_class: string;
	wa_number: string;
	pickup_date: string;
	pickup_slot: string;
	subtotal: number;
	unique_code: number;
	total_amount: number;
	status: OrderStatus;
	qris_payload: string | null;
	qris_generated_at: string | null;
	proof_object_key: string | null;
	proof_content_type: string | null;
	proof_size: number | null;
	proof_sha256: string | null;
	proof_attempts: number;
	proof_uploaded_at: string | null;
	verified_amount: number | null;
	rejection_reason: string | null;
	pickup_status: PickupStatus;
	picked_up_at: string | null;
	expires_at: string;
	paid_at: string | null;
	reviewed_by: string | null;
	reviewed_at: string | null;
	created_at: string;
	updated_at: string;
};

export type OrderItemRow = {
	order_id: string;
	product_id: number | null;
	product_code: string;
	product_name: string;
	unit_price: number;
	quantity: number;
	line_total: number;
};

export type PaymentReviewRow = {
	id: number;
	order_id: string;
	admin_username: string;
	action: 'APPROVE' | 'REJECT';
	verified_amount: number | null;
	note: string | null;
	created_at: string;
};

/** Jumlah id maksimum per query `IN (...)` agar tidak melewati batas parameter D1. */
const ITEMS_QUERY_CHUNK = 90;

export type OrderListFilter = {
	status?: string;
	search?: string;
	fromSql?: string;
	toSql?: string;
	limit: number;
	offset: number;
};

export async function getOrderByLookupToken(db: D1Database, token: string): Promise<OrderRow | null> {
	return db.prepare('SELECT * FROM orders WHERE lookup_token = ?').bind(token).first<OrderRow>();
}

export async function getOrderById(db: D1Database, id: string): Promise<OrderRow | null> {
	return db.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first<OrderRow>();
}

export async function getOrderByVerificationToken(db: D1Database, token: string): Promise<OrderRow | null> {
	return db.prepare('SELECT * FROM orders WHERE verification_token = ?').bind(token).first<OrderRow>();
}

export async function getOrderItems(db: D1Database, orderId: string): Promise<OrderItemRow[]> {
	const result = await db
		.prepare(
			`SELECT order_id, product_id, product_code, product_name, unit_price, quantity, line_total
			 FROM order_items WHERE order_id = ? ORDER BY id ASC`
		)
		.bind(orderId)
		.all<OrderItemRow>();
	return result.results;
}

/** Ambil item banyak pesanan sekaligus (menghindari N+1 pada daftar admin). */
export async function getItemsForOrders(
	db: D1Database,
	orderIds: readonly string[]
): Promise<Map<string, OrderItemRow[]>> {
	const grouped = new Map<string, OrderItemRow[]>();
	if (orderIds.length === 0) return grouped;
	// D1 membatasi sekitar 100 parameter terikat per query. Ekspor CSV bisa memuat
	// seluruh pesanan lunas (bisa > 100), jadi id dipecah agar query tetap valid.
	for (let start = 0; start < orderIds.length; start += ITEMS_QUERY_CHUNK) {
		const chunk = orderIds.slice(start, start + ITEMS_QUERY_CHUNK);
		const placeholders = chunk.map(() => '?').join(', ');
		const result = await db
			.prepare(
				`SELECT order_id, product_id, product_code, product_name, unit_price, quantity, line_total
				 FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`
			)
			.bind(...chunk)
			.all<OrderItemRow>();
		for (const row of result.results) {
			const list = grouped.get(row.order_id) ?? [];
			list.push(row);
			grouped.set(row.order_id, list);
		}
	}
	return grouped;
}

export async function getPaymentReviews(db: D1Database, orderId: string): Promise<PaymentReviewRow[]> {
	const result = await db
		.prepare(
			`SELECT id, order_id, admin_username, action, verified_amount, note, created_at
			 FROM payment_reviews WHERE order_id = ? ORDER BY id ASC`
		)
		.bind(orderId)
		.all<PaymentReviewRow>();
	return result.results;
}

/**
 * Total pesanan yang masih "berjalan" untuk rentang nominal tertentu.
 * DITOLAK ikut dihitung karena reservasinya masih ditahan sampai siswa unggah ulang.
 */
export async function getUsedActiveTotals(
	db: D1Database,
	minTotal: number,
	maxTotal: number
): Promise<number[]> {
	const result = await db
		.prepare(
			`SELECT total_amount FROM orders
			 WHERE status IN ('MENUNGGU_PEMBAYARAN', 'MENUNGGU_VERIFIKASI', 'DITOLAK')
			   AND total_amount BETWEEN ? AND ?`
		)
		.bind(minTotal, maxTotal)
		.all<{ total_amount: number }>();
	return result.results.map((row) => Number(row.total_amount));
}

/** Cari pesanan lain yang memakai hash bukti yang sama (deteksi bukti daur ulang). */
export async function findOtherOrderWithProofHash(
	db: D1Database,
	sha256: string,
	excludeOrderId: string
): Promise<string | null> {
	const row = await db
		.prepare('SELECT id FROM orders WHERE proof_sha256 = ? AND id <> ? LIMIT 1')
		.bind(sha256, excludeOrderId)
		.first<{ id: string }>();
	return row?.id ?? null;
}

/**
 * Escape wildcard LIKE pada kata kunci pencarian admin.
 * Tanpa ini, siswa bisa "menemukan" seluruh tabel hanya dengan mengetik `%` atau `_`.
 */
export function escapeLikePattern(value: string): string {
	return `%${String(value).replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function buildWhere(filter: Omit<OrderListFilter, 'limit' | 'offset'>): {
	clause: string;
	binds: unknown[];
} {
	const conditions: string[] = [];
	const binds: unknown[] = [];

	if (filter.status && filter.status !== 'ALL') {
		conditions.push('status = ?');
		binds.push(filter.status);
	}
	if (filter.search) {
		const like = escapeLikePattern(filter.search);
		conditions.push(
			`(customer_name LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\' OR wa_number LIKE ? ESCAPE '\\')`
		);
		binds.push(like, like, like);
	}
	if (filter.fromSql) {
		conditions.push('created_at >= ?');
		binds.push(filter.fromSql);
	}
	if (filter.toSql) {
		conditions.push('created_at < ?');
		binds.push(filter.toSql);
	}

	return {
		clause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
		binds
	};
}

export async function listAdminOrders(db: D1Database, filter: OrderListFilter): Promise<OrderRow[]> {
	const { clause, binds } = buildWhere(filter);
	// Antrean verifikasi dibaca dari yang paling lama menunggu (docs/WORKFLOW §5);
	// status lain tetap terbaru dulu.
	const direction = filter.status === 'MENUNGGU_VERIFIKASI' ? 'ASC' : 'DESC';
	const result = await db
		.prepare(
			`SELECT * FROM orders ${clause} ORDER BY created_at ${direction}, id ${direction} LIMIT ? OFFSET ?`
		)
		.bind(...binds, filter.limit, filter.offset)
		.all<OrderRow>();
	return result.results;
}

export async function countAdminOrders(
	db: D1Database,
	filter: Omit<OrderListFilter, 'limit' | 'offset'>
): Promise<number> {
	const { clause, binds } = buildWhere(filter);
	const row = await db
		.prepare(`SELECT COUNT(*) AS total FROM orders ${clause}`)
		.bind(...binds)
		.first<{ total: number }>();
	return Number(row?.total ?? 0);
}

/**
 * Pesanan DIBAYAR untuk ekspor CSV (terbaru lebih dulu).
 * `paid_at` adalah timestamp SQL UTC; batas rentang dihitung pemanggil dalam UTC juga.
 */
export type PaidExportRange = { fromSql?: string; toSql?: string };

export async function listPaidOrdersForExport(
	db: D1Database,
	range: PaidExportRange = {}
): Promise<OrderRow[]> {
	const conditions = ["status = 'DIBAYAR'"];
	const binds: unknown[] = [];
	if (range.fromSql) {
		conditions.push('paid_at >= ?');
		binds.push(range.fromSql);
	}
	if (range.toSql) {
		conditions.push('paid_at < ?');
		binds.push(range.toSql);
	}

	const statement = db.prepare(
		`SELECT * FROM orders WHERE ${conditions.join(' AND ')} ORDER BY paid_at DESC, id DESC`
	);
	const result =
		binds.length > 0 ? await statement.bind(...binds).all<OrderRow>() : await statement.all<OrderRow>();
	return result.results;
}

export type NewOrderRow = {
	id: string;
	lookupToken: string;
	verificationToken: string;
	customerName: string;
	customerClass: string;
	waNumber: string;
	pickupDate: string;
	pickupSlot: string;
	subtotal: number;
	uniqueCode: number;
	totalAmount: number;
	qrisPayload: string;
	expiresAt: string;
	nowSql: string;
};

/** Statement insert pesanan baru (dipakai dalam batch bersama reservasi + item). */
export function insertOrderStmt(db: D1Database, order: NewOrderRow): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO orders (
				id, lookup_token, verification_token, customer_name, customer_class, wa_number,
				pickup_date, pickup_slot, subtotal, unique_code, total_amount, status,
				qris_payload, qris_generated_at, expires_at, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MENUNGGU_PEMBAYARAN', ?, ?, ?, ?, ?)`
		)
		.bind(
			order.id,
			order.lookupToken,
			order.verificationToken,
			order.customerName,
			order.customerClass,
			order.waNumber,
			order.pickupDate,
			order.pickupSlot,
			order.subtotal,
			order.uniqueCode,
			order.totalAmount,
			order.qrisPayload,
			order.nowSql,
			order.expiresAt,
			order.nowSql,
			order.nowSql
		);
}

export type NewOrderItem = {
	productId: number | null;
	code: string;
	name: string;
	price: number;
	quantity: number;
};

/** Statement insert snapshot item pesanan (satu statement multi-row). */
export function insertOrderItemsStmt(
	db: D1Database,
	orderId: string,
	items: readonly NewOrderItem[]
): D1PreparedStatement {
	const values = items.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
	const binds: unknown[] = [];
	for (const item of items) {
		binds.push(
			orderId,
			item.productId,
			item.code,
			item.name,
			item.price,
			item.quantity,
			item.price * item.quantity
		);
	}
	return db
		.prepare(
			`INSERT INTO order_items
			 	(order_id, product_id, product_code, product_name, unit_price, quantity, line_total)
			 VALUES ${values}`
		)
		.bind(...binds);
}
