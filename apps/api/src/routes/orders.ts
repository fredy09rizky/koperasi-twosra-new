import { Hono } from 'hono';
import { LIMITS, createOrderSchema, isPlausibleOrderToken, toFieldErrors } from '@koperasi/shared';
import type { AppEnv } from '../types';
import { fail, getClientIp, ok, readJson } from '../lib/http';
import { enforceRateLimit } from '../lib/rate-limit';
import { createTelegramNotifier } from '../lib/telegram';
import { getOrderByLookupToken, getOrderItems, getPaymentReviews } from '../db/orders';
import { getSettings } from '../db/settings';
import { buildPaymentForOrder, buildStudentOrder } from '../services/orders';
import { createOrder } from '../services/order-create';
import { cancelOrder, getProofObjectForStudent, uploadProof } from '../services/proof';
import { formValue, readFormData, respondFailure } from './helpers';

const orderRoutes = new Hono<AppEnv>();

orderRoutes.post('/orders', async (c) => {
	const limited = await enforceRateLimit(c, 'order-create');
	if (limited) return limited;

	const body = await readJson(c);
	const parsed = createOrderSchema.safeParse(body);
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Data pesanan tidak valid.', toFieldErrors(parsed.error));
	}

	const result = await createOrder({
		db: c.env.DB,
		env: c.env,
		input: parsed.data,
		notify: createTelegramNotifier(c)
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data, 201);
});

orderRoutes.get('/orders/:lookupToken', async (c) => {
	const token = c.req.param('lookupToken');
	// Tolak token berbentuk sampah sebelum menyentuh DB / menulis baris rate limit.
	if (!isPlausibleOrderToken(token)) {
		return fail(c, 404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	}
	// Kunci IP + token: siswa di balik NAT sekolah tidak saling mengunci kuota.
	const limited = await enforceRateLimit(c, 'order-read', `${getClientIp(c)}:${token}`);
	if (limited) return limited;

	const order = await getOrderByLookupToken(c.env.DB, token);
	if (!order) return fail(c, 404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');

	const [items, reviews] = await Promise.all([
		getOrderItems(c.env.DB, order.id),
		getPaymentReviews(c.env.DB, order.id)
	]);

	// Siswa yang membuka ulang tautan pesanan harus tetap bisa melihat QRIS.
	let payment = null;
	if (order.status === 'MENUNGGU_PEMBAYARAN') {
		const settings = await getSettings(c.env.DB);
		payment = buildPaymentForOrder(order, settings?.qris_merchant_name ?? null);
	}
	return ok(c, buildStudentOrder(order, items, reviews, new Date(), payment));
});

orderRoutes.post('/orders/:lookupToken/proof', async (c) => {
	if (!isPlausibleOrderToken(c.req.param('lookupToken'))) {
		return fail(c, 404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	}
	const limited = await enforceRateLimit(c, 'proof-upload');
	if (limited) return limited;

	// Tolak body terlalu besar sebelum multipart diparse (hemat memori isolate).
	const declaredLength = Number(c.req.header('content-length') ?? 0);
	if (Number.isFinite(declaredLength) && declaredLength > LIMITS.PROOF_MAX_BYTES + 512 * 1024) {
		return fail(
			c,
			413,
			'PROOF_INVALID',
			`Ukuran file maksimal ${Math.round(LIMITS.PROOF_MAX_BYTES / (1024 * 1024))} MB.`
		);
	}
	const contentType = String(c.req.header('content-type') ?? '').toLowerCase();
	if (!contentType.includes('multipart/form-data')) {
		return fail(c, 422, 'PROOF_REQUIRED', 'Unggah file bukti dengan form multipart field "proof".');
	}

	const form = await readFormData(c);
	if (!form) return fail(c, 422, 'PROOF_REQUIRED', 'Unggah file bukti dengan field "proof".');

	const result = await uploadProof({
		db: c.env.DB,
		bucket: c.env.BUCKET,
		env: c.env,
		lookupToken: c.req.param('lookupToken'),
		file: formValue(form, 'proof'),
		notify: createTelegramNotifier(c)
	});
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

orderRoutes.get('/orders/:lookupToken/proof', async (c) => {
	const token = c.req.param('lookupToken');
	if (!isPlausibleOrderToken(token)) {
		return fail(c, 404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	}
	const limited = await enforceRateLimit(c, 'order-read', `${getClientIp(c)}:${token}`);
	if (limited) return limited;

	const result = await getProofObjectForStudent(c.env.DB, c.env.BUCKET, token);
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

orderRoutes.post('/orders/:lookupToken/cancel', async (c) => {
	const token = c.req.param('lookupToken');
	if (!isPlausibleOrderToken(token)) {
		return fail(c, 404, 'NOT_FOUND', 'Pesanan tidak ditemukan.');
	}
	const limited = await enforceRateLimit(c, 'order-read', `${getClientIp(c)}:${token}`);
	if (limited) return limited;

	const result = await cancelOrder(c.env.DB, token);
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

export default orderRoutes;
