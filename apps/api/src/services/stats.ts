import {
	ORDER_STATUSES,
	addDaysIsoDate,
	diffIsoDays,
	formatWibDate,
	isValidIsoDate,
	type AdminStatsDto,
	type OrderStatus,
	type OrderStatusCountDto,
	type StatsRangeDto,
	type StatsSeriesPointDto
} from '@koperasi/shared';
import {
	countOrdersByStatus,
	getPaidSummary,
	getRevenueSeries,
	getStatusCounts,
	getTopProducts
} from '../db/stats';
import { currentWibMonth, wibRangeSql } from '../lib/time';

const TOP_PRODUCTS_LIMIT = 6;
const MAX_SERIES_DAYS = 400;
const STATUS_SET = new Set<string>(ORDER_STATUSES);

export type StatsRange = StatsRangeDto;

/** Tentukan rentang statistik; default bulan berjalan WIB. `null` bila tanggal tidak masuk akal. */
export function resolveStatsRange(
	from: string | undefined,
	to: string | undefined,
	now: Date = new Date()
): StatsRange | null {
	if (from || to) {
		if (!from || !to) return null;
		if (!isValidIsoDate(from) || !isValidIsoDate(to)) return null;
		if (diffIsoDays(from, to) < 0) return null;
		return { from, to, label: `${formatWibDate(from)} – ${formatWibDate(to)}` };
	}
	const month = currentWibMonth(now);
	return { ...month, label: 'Bulan ini' };
}

/** Lengkapi tanggal yang tidak punya transaksi dengan nilai nol (untuk grafik). */
export function completeSeries(
	series: readonly StatsSeriesPointDto[],
	from: string,
	to: string
): StatsSeriesPointDto[] {
	const totalDays = diffIsoDays(from, to) + 1;
	if (totalDays <= 0 || totalDays > MAX_SERIES_DAYS) return [...series];
	const byDate = new Map(series.map((point) => [point.date, point]));
	const output: StatsSeriesPointDto[] = [];
	for (let offset = 0; offset < totalDays; offset += 1) {
		const date = addDaysIsoDate(from, offset);
		output.push(byDate.get(date) ?? { date, revenue: 0, orders: 0 });
	}
	return output;
}

function toStatusCounts(rows: readonly { status: string; count: number }[]): OrderStatusCountDto[] {
	return rows
		.filter((row) => STATUS_SET.has(row.status))
		.map((row) => ({ status: row.status as OrderStatus, count: row.count }));
}

export async function getAdminStats(
	db: D1Database,
	from: string | undefined,
	to: string | undefined,
	now: Date = new Date()
): Promise<AdminStatsDto | null> {
	const range = resolveStatsRange(from, to, now);
	if (!range) return null;

	const bounds = wibRangeSql(range.from, range.to);
	const [summary, series, topProducts, statusCounts, pendingVerification, waitingPayment] =
		await Promise.all([
			getPaidSummary(db, bounds.start, bounds.end),
			getRevenueSeries(db, bounds.start, bounds.end),
			getTopProducts(db, bounds.start, bounds.end, TOP_PRODUCTS_LIMIT),
			getStatusCounts(db, bounds.start, bounds.end),
			countOrdersByStatus(db, 'MENUNGGU_VERIFIKASI'),
			countOrdersByStatus(db, 'MENUNGGU_PEMBAYARAN')
		]);

	const averageOrderValue =
		summary.paid_orders > 0 ? Math.round(summary.gross_revenue / summary.paid_orders) : 0;

	return {
		range,
		kpi: {
			gross_revenue: summary.gross_revenue,
			net_revenue: summary.gross_revenue,
			paid_orders: summary.paid_orders,
			items_sold: summary.items_sold,
			average_order_value: averageOrderValue,
			pending_verification: pendingVerification,
			waiting_payment: waitingPayment
		},
		series: completeSeries(series, range.from, range.to),
		top_products: topProducts,
		status_counts: toStatusCounts(statusCounts)
	};
}
