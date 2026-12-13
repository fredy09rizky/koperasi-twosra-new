import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { isPlausibleOrderToken } from '@koperasi/shared';
import { fail, getClientIp, ok } from '../lib/http';
import { environmentOf } from '../lib/env';
import { enforceRateLimit } from '../lib/rate-limit';
import { getPublicProducts } from '../services/products';
import { getStorePublic } from '../services/settings';
import { optimizeImage } from '../services/image-optimizer';
import { verifyByToken } from '../services/verification';
import { respondFailure } from './helpers';

const publicRoutes = new Hono<AppEnv>();

publicRoutes.get('/health', (c) => {
	return ok(c, {
		ok: true,
		time: new Date().toISOString(),
		environment: environmentOf(c.env)
	});
});

publicRoutes.get('/products', async (c) => {
	const products = await getPublicProducts(c.env.DB);
	// Katalog bukan data pesanan: cache publik singkat agar NAT sekolah tidak
	// menghabiskan kuota D1. Server tetap memvalidasi stok/harga saat checkout.
	c.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');
	return ok(c, { products });
});

publicRoutes.get('/store', async (c) => {
	const store = await getStorePublic(c.env.DB, c.env);
	return ok(c, store);
});

publicRoutes.get('/image-optimize', async (c) => {
	const limited = await enforceRateLimit(c, 'image-optimize');
	if (limited) return limited;

	const result = await optimizeImage({
		env: c.env,
		requestUrl: c.req.url,
		rawUrl: c.req.query('url') ?? '',
		width: c.req.query('width'),
		height: c.req.query('height'),
		quality: c.req.query('quality'),
		fit: c.req.query('fit')
	});
	if (!result.ok) {
		const code = result.status === 403 ? 'FORBIDDEN' : 'VALIDATION_ERROR';
		return fail(c, result.status, code, result.message);
	}
	return result.response;
});

publicRoutes.get('/verify/:verificationToken', async (c) => {
	const token = c.req.param('verificationToken');
	// Tolak token berbentuk sampah sebelum menyentuh DB / menulis baris rate limit.
	if (!isPlausibleOrderToken(token)) {
		return fail(c, 404, 'NOT_FOUND', 'Tautan verifikasi tidak valid.');
	}
	// Kunci IP + token: verifikasi publik tidak saling mengunci antar siswa satu NAT.
	const limited = await enforceRateLimit(c, 'verify-read', `${getClientIp(c)}:${token}`);
	if (limited) return limited;

	if (!token) return fail(c, 404, 'NOT_FOUND', 'Tautan verifikasi tidak valid.');
	const result = await verifyByToken(c.env.DB, token);
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

export default publicRoutes;
