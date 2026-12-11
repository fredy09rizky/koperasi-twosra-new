/** Query statistik. Semua agregat pendapatan hanya dari pesanan DIBAYAR. */

export type PaidSummaryRow = {
	gross_revenue: number;
	paid_orders: number;
	items_sold: number;
};

export type SeriesRow = {
	date: string;
	revenue: number;
	orders: number;
};

export type TopProductRow = {
	product_code: string;
	product_name: string;
	quantity: number;
	revenue: number;
};

export type StatusCountRow = {
	status: string;
	count: number;
};

/** Ringkasan pendapatan pesanan DIBAYAR pada rentang `paid_at` [start, end). */
export async function getPaidSummary(
	db: D1Database,
	startSql: string,
	endSql: string
): Promise<PaidSummaryRow> {
	const row = await db
		.prepare(
			`SELECT
				COALESCE(SUM(o.total_amount), 0) AS gross_revenue,
				COUNT(*) AS paid_orders,
				COALESCE((
					SELECT SUM(oi.quantity) FROM order_items oi
					JOIN orders po ON po.id = oi.order_id
					WHERE po.status = 'DIBAYAR' AND po.paid_at >= ? AND po.paid_at < ?
				), 0) AS items_sold
			 FROM orders o
			 WHERE o.status = 'DIBAYAR' AND o.paid_at >= ? AND o.paid_at < ?`
		)
		.bind(startSql, endSql, startSql, endSql)
		.first<PaidSummaryRow>();
	return {
		gross_revenue: Number(row?.gross_revenue ?? 0),
		paid_orders: Number(row?.paid_orders ?? 0),
		items_sold: Number(row?.items_sold ?? 0)
	};
}

/** Seri pendapatan harian berdasarkan tanggal WIB (paid_at disimpan UTC). */
export async function getRevenueSeries(
	db: D1Database,
	startSql: string,
	endSql: string
): Promise<SeriesRow[]> {
	const result = await db
		.prepare(
			`SELECT date(paid_at, '+7 hours') AS date,
				COALESCE(SUM(total_amount), 0) AS revenue,
				COUNT(*) AS orders
			 FROM orders
			 WHERE status = 'DIBAYAR' AND paid_at >= ? AND paid_at < ?
			 GROUP BY date(paid_at, '+7 hours')
			 ORDER BY date ASC`
		)
		.bind(startSql, endSql)
		.all<SeriesRow>();
	return result.results.map((row) => ({
		date: String(row.date),
		revenue: Number(row.revenue),
		orders: Number(row.orders)
	}));
}

export async function getTopProducts(
	db: D1Database,
	startSql: string,
	endSql: string,
	limit: number
): Promise<TopProductRow[]> {
	const result = await db
		.prepare(
			`SELECT oi.product_code, oi.product_name,
				SUM(oi.quantity) AS quantity, SUM(oi.line_total) AS revenue
			 FROM order_items oi
			 JOIN orders o ON o.id = oi.order_id
			 WHERE o.status = 'DIBAYAR' AND o.paid_at >= ? AND o.paid_at < ?
			 GROUP BY oi.product_code, oi.product_name
			 ORDER BY quantity DESC, revenue DESC
			 LIMIT ?`
		)
		.bind(startSql, endSql, limit)
		.all<TopProductRow>();
	return result.results.map((row) => ({
		product_code: String(row.product_code),
		product_name: String(row.product_name),
		quantity: Number(row.quantity),
		revenue: Number(row.revenue)
	}));
}

/** Distribusi status pesanan yang dibuat pada rentang tanggal. */
export async function getStatusCounts(
	db: D1Database,
	startSql: string,
	endSql: string
): Promise<StatusCountRow[]> {
	const result = await db
		.prepare(
			`SELECT status, COUNT(*) AS count FROM orders
			 WHERE created_at >= ? AND created_at < ?
			 GROUP BY status ORDER BY count DESC`
		)
		.bind(startSql, endSql)
		.all<StatusCountRow>();
	return result.results.map((row) => ({ status: String(row.status), count: Number(row.count) }));
}

export async function countOrdersByStatus(db: D1Database, status: string): Promise<number> {
	const row = await db
		.prepare('SELECT COUNT(*) AS total FROM orders WHERE status = ?')
		.bind(status)
		.first<{ total: number }>();
	return Number(row?.total ?? 0);
}
