/** Insert jejak audit keputusan admin; dijaga status order MENUNGGU_VERIFIKASI. */
export function insertReviewStmt(
	db: D1Database,
	input: {
		orderId: string;
		adminUsername: string;
		action: 'APPROVE' | 'REJECT';
		verifiedAmount: number | null;
		note: string | null;
		nowSql: string;
	}
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO payment_reviews (order_id, admin_username, action, verified_amount, note, created_at)
			 SELECT ?, ?, ?, ?, ?, ?
			 WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'MENUNGGU_VERIFIKASI')`
		)
		.bind(
			input.orderId,
			input.adminUsername,
			input.action,
			input.verifiedAmount,
			input.note,
			input.nowSql,
			input.orderId
		);
}
