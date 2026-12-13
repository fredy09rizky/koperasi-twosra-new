/** Query reservasi stok. Semua statement yang dipakai dalam batch diekspor sebagai builder. */

export type ReserveInput = {
	orderId: string;
	productId: number | null;
	productCode: string;
	quantity: number;
	expiresAt: string;
};

/**
 * Insert reservasi dengan penjagaan stok di dalam satu statement.
 * Baris hanya dibuat bila stok tersedia (stok fisik - reservasi aktif) >= quantity.
 * Pemanggil wajib memeriksa `meta.changes === 1`.
 */
export function reserveStockStmt(db: D1Database, input: ReserveInput, nowSql: string): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO stock_reservations
			 	(order_id, product_id, product_code, quantity, status, expires_at, created_at)
			 SELECT ?, ?, ?, ?, 'RESERVED', ?, ?
			 WHERE (
			 	SELECT COALESCE(p.stock, 0) - COALESCE((
			 		SELECT SUM(r.quantity) FROM stock_reservations r
			 		WHERE r.product_code = p.code AND r.status = 'RESERVED' AND r.expires_at > ?
			 	), 0)
			 	FROM products p WHERE p.code = ?
			 ) >= ?`
		)
		.bind(
			input.orderId,
			input.productId,
			input.productCode,
			input.quantity,
			input.expiresAt,
			nowSql,
			nowSql,
			input.productCode,
			input.quantity
		);
}

/** Lepas reservasi kedaluwarsa yang masih RESERVED (lazy sweep + cron). */
export async function sweepExpiredReservations(db: D1Database, nowSql: string): Promise<number> {
	const result = await db
		.prepare(
			`UPDATE stock_reservations
			 SET status = 'RELEASED', released_at = ?, release_reason = 'EXPIRED'
			 WHERE status = 'RESERVED' AND expires_at <= ?`
		)
		.bind(nowSql, nowSql)
		.run();
	return Number(result.meta.changes ?? 0);
}

/**
 * Perpanjang reservasi RESERVED milik satu pesanan (setelah bukti diunggah).
 * Dikembalikan sebagai statement agar ikut dalam batch yang sama dengan update
 * `orders.expires_at`, sehingga stok tidak bisa lepas di antara dua tulisan.
 * Guard `EXISTS ... o.expires_at = ?` memastikan reservasi tidak diperpanjang bila
 * update pesanan pada batch yang sama ternyata tidak berubah (mis. balapan unggahan).
 */
export function extendReservationsStmt(
	db: D1Database,
	orderId: string,
	expiresAt: string
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE stock_reservations SET expires_at = ?
			 WHERE order_id = ? AND status = 'RESERVED'
			   AND EXISTS (
			   	SELECT 1 FROM orders o
			   	WHERE o.id = ? AND o.status = 'MENUNGGU_VERIFIKASI' AND o.expires_at = ?
			   )`
		)
		.bind(expiresAt, orderId, orderId, expiresAt);
}

/** Lepas reservasi saat pesanan dibatalkan; dijaga status order DIBATALKAN. */
export function releaseReservationsStmt(
	db: D1Database,
	orderId: string,
	nowSql: string,
	reason: string
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE stock_reservations
			 SET status = 'RELEASED', released_at = ?, release_reason = ?
			 WHERE order_id = ? AND status = 'RESERVED'
			   AND EXISTS (SELECT 1 FROM orders o WHERE o.id = ? AND o.status = 'DIBATALKAN')`
		)
		.bind(nowSql, reason, orderId, orderId);
}

/** Lepas reservasi pesanan yang baru saja ditandai KEDALUWARSA (lazy expiry). */
export function releaseReservationsForExpiredOrderStmt(
	db: D1Database,
	orderId: string,
	nowSql: string
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE stock_reservations
			 SET status = 'RELEASED', released_at = ?, release_reason = 'EXPIRED'
			 WHERE order_id = ? AND status = 'RESERVED'
			   AND EXISTS (SELECT 1 FROM orders o WHERE o.id = ? AND o.status = 'KEDALUWARSA')`
		)
		.bind(nowSql, orderId, orderId);
}

/**
 * Potong stok fisik untuk satu item saat approve.
 * Dijaga keberadaan reservasi RESERVED + status order DIBAYAR agar aksi ganda
 * tidak pernah memotong stok dua kali.
 */
export function consumeProductStockStmt(
	db: D1Database,
	orderId: string,
	productCode: string,
	quantity: number,
	nowSql: string
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE products SET stock = stock - ?, updated_at = ?
			 WHERE code = ?
			   AND EXISTS (
			   	SELECT 1 FROM stock_reservations
			   	WHERE order_id = ? AND product_code = ? AND status = 'RESERVED'
			   )
			   AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'DIBAYAR')`
		)
		.bind(quantity, nowSql, productCode, orderId, productCode, orderId);
}

/** Ubah seluruh reservasi pesanan menjadi CONSUMED; dijaga status order DIBAYAR. */
export function consumeReservationsStmt(
	db: D1Database,
	orderId: string,
	nowSql: string
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE stock_reservations SET status = 'CONSUMED', consumed_at = ?
			 WHERE order_id = ? AND status = 'RESERVED'
			   AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'DIBAYAR')`
		)
		.bind(nowSql, orderId, orderId);
}
