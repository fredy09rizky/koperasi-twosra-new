import { Hono } from 'hono';
import {
	LIMITS,
	addDaysIsoDate,
	approvePaymentSchema,
	exportOrdersQuerySchema,
	orderListQuerySchema,
	rejectPaymentSchema,
	toFieldErrors
} from '@koperasi/shared';
import type { AppEnv } from '../types';
import { fail, getClientIp, ok, readJson } from '../lib/http';
import { createTelegramNotifier } from '../lib/telegram';
import { getItemsForOrders, listPaidOrdersForExport } from '../db/orders';
import { approveOrder, pickupOrder, rejectOrder } from '../services/admin-orders';
import { getOrderDetail, listOrders } from '../services/admin-order-list';
import { buildCsvFileName, buildOrdersCsv, type CsvOrderRow } from '../services/csv';
import { getProofObjectForAdmin } from '../services/proof';
import { respondFailure } from './helpers';
import { wibDayStartSql, wibRangeSql } from '../lib/time';

const adminOrderRoutes = new Hono<AppEnv>();

// Wajib didaftarkan sebelum `/:id` agar tidak tertangkap sebagai ID pesanan.
adminOrderRoutes.get('/export.csv', async (c) => {
	// Filter tanggal opsional (WIB). Tanpa filter: seluruh pesanan lunas (perilaku lama).
	const parsed = exportOrdersQuerySchema.safeParse(c.req.query());
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Rentang ekspor tidak valid.', toFieldErrors(parsed.error));
	}
	const { from, to } = parsed.data;
	let range: { fromSql?: string; toSql?: string } = {};
	if (from && to) {
		const bounds = wibRangeSql(from, to);
		range = { fromSql: bounds.start, toSql: bounds.end };
	} else {
		// Hanya salah satu ujung diisi: tetap boleh, batas dihitung per ujung.
		if (from) range.fromSql = wibDayStartSql(from);
		if (to) range.toSql = wibDayStartSql(addDaysIsoDate(to, 1));
	}

	const orders = await listPaidOrdersForExport(c.env.DB, range);
	const itemsByOrder = await getItemsForOrders(
		c.env.DB,
		orders.map((order) => order.id)
	);
	const rows: CsvOrderRow[] = orders.map((order) => ({
		id: order.id,
		created_at: order.created_at,
		paid_at: order.paid_at,
		customer_name: order.customer_name,
		customer_class: order.customer_class,
		wa_number: order.wa_number,
		pickup_date: order.pickup_date,
		pickup_slot: order.pickup_slot,
		items: (itemsByOrder.get(order.id) ?? []).map((item) => ({
			product_name: item.product_name,
			quantity: Number(item.quantity)
		})),
		subtotal: Number(order.subtotal),
		unique_code: Number(order.unique_code),
		total_amount: Number(order.total_amount),
		pickup_status: order.pickup_status
	}));

	return new Response(buildOrdersCsv(rows), {
		status: 200,
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${buildCsvFileName()}"`,
			'Cache-Control': 'no-store'
		}
	});
});

adminOrderRoutes.get('/', async (c) => {
	const parsed = orderListQuerySchema.safeParse(c.req.query());
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Filter pesanan tidak valid.', toFieldErrors(parsed.error));
	}
	const result = await listOrders(c.env.DB, {
		status: parsed.data.status,
		search: parsed.data.search,
		from: parsed.data.from,
		to: parsed.data.to,
		page: parsed.data.page ?? 1,
		limit: parsed.data.limit ?? LIMITS.PAGE_SIZE_DEFAULT
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminOrderRoutes.get('/:id', async (c) => {
	const result = await getOrderDetail(c.env.DB, c.req.param('id'));
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminOrderRoutes.get('/:id/proof', async (c) => {
	const result = await getProofObjectForAdmin(c.env.DB, c.env.BUCKET, c.req.param('id'));
	if (!result.ok) return respondFailure(c, result);
	return new Response(result.data.object.body, {
		status: 200,
		headers: {
			'Content-Type': result.data.contentType,
			'Cache-Control': 'private, no-store',
			'X-Content-Type-Options': 'nosniff'
		}
	});
});

adminOrderRoutes.post('/:id/approve', async (c) => {
	const parsed = approvePaymentSchema.safeParse(await readJson(c));
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Data verifikasi tidak valid.', toFieldErrors(parsed.error));
	}
	const result = await approveOrder({
		db: c.env.DB,
		env: c.env,
		orderId: c.req.param('id'),
		adminUsername: c.get('adminUsername'),
		ip: getClientIp(c),
		notify: createTelegramNotifier(c),
		input: parsed.data
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminOrderRoutes.post('/:id/reject', async (c) => {
	const parsed = rejectPaymentSchema.safeParse(await readJson(c));
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Data penolakan tidak valid.', toFieldErrors(parsed.error));
	}
	const result = await rejectOrder({
		db: c.env.DB,
		env: c.env,
		orderId: c.req.param('id'),
		adminUsername: c.get('adminUsername'),
		ip: getClientIp(c),
		notify: createTelegramNotifier(c),
		input: parsed.data
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminOrderRoutes.post('/:id/pickup', async (c) => {
	const result = await pickupOrder({
		db: c.env.DB,
		env: c.env,
		orderId: c.req.param('id'),
		adminUsername: c.get('adminUsername'),
		ip: getClientIp(c),
		notify: createTelegramNotifier(c)
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

export default adminOrderRoutes;
