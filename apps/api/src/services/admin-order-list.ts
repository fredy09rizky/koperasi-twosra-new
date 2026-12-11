import {
	ORDER_STATUSES,
	addDaysIsoDate,
	diffIsoDays,
	type AdminOrderDetailDto,
	type AdminOrderSummaryDto,
	type PaginatedDto
} from '@koperasi/shared';
import {
	countAdminOrders,
	getItemsForOrders,
	getOrderById,
	getOrderItems,
	getPaymentReviews,
	listAdminOrders
} from '../db/orders';
import { wibDayStartSql, wibRangeSql } from '../lib/time';
import { buildAdminDetail, buildAdminSummary } from './orders';
import { failure, type ServiceResult } from './result';

const STATUS_SET = new Set<string>(ORDER_STATUSES);

export type AdminOrderQuery = {
	status?: string;
	search?: string;
	from?: string;
	to?: string;
	page: number;
	limit: number;
};

export async function listOrders(
	db: D1Database,
	query: AdminOrderQuery
): Promise<ServiceResult<PaginatedDto<AdminOrderSummaryDto>>> {
	if (query.status && query.status !== 'ALL' && !STATUS_SET.has(query.status)) {
		return failure(422, 'VALIDATION_ERROR', 'Status pesanan tidak dikenal.', {
			status: 'Status pesanan tidak valid'
		});
	}
	if (query.from && query.to && diffIsoDays(query.from, query.to) < 0) {
		return failure(422, 'VALIDATION_ERROR', 'Rentang tanggal tidak valid.', {
			from: 'Tanggal awal harus sebelum tanggal akhir'
		});
	}

	let fromSql: string | undefined;
	let toSql: string | undefined;
	if (query.from && query.to) {
		const range = wibRangeSql(query.from, query.to);
		fromSql = range.start;
		toSql = range.end;
	} else if (query.from) {
		fromSql = wibDayStartSql(query.from);
	} else if (query.to) {
		toSql = wibDayStartSql(addDaysIsoDate(query.to, 1));
	}

	const page = Math.max(1, query.page);
	const limit = Math.max(1, query.limit);
	const filter = { status: query.status, search: query.search, fromSql, toSql };
	const [total, rows] = await Promise.all([
		countAdminOrders(db, filter),
		listAdminOrders(db, { ...filter, limit, offset: (page - 1) * limit })
	]);

	const itemsByOrder = await getItemsForOrders(
		db,
		rows.map((row) => row.id)
	);
	const items = rows.map((row) => buildAdminSummary(row, itemsByOrder.get(row.id) ?? [], []));

	return {
		ok: true,
		data: {
			items,
			page,
			limit,
			total,
			total_pages: Math.ceil(total / limit)
		}
	};
}

export async function getOrderDetail(
	db: D1Database,
	orderId: string
): Promise<ServiceResult<AdminOrderDetailDto>> {
	const order = await getOrderById(db, orderId);
	if (!order) return failure(404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	const [items, reviews] = await Promise.all([getOrderItems(db, orderId), getPaymentReviews(db, orderId)]);
	return { ok: true, data: buildAdminDetail(order, items, reviews) };
}
