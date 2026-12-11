import { Hono } from 'hono';
import type { Context } from 'hono';
import type { AppEnv } from '../types';
import { fail } from '../lib/http';
import { sanitizeFileKey } from '../services/images';

const fileRoutes = new Hono<AppEnv>();

/**
 * Hanya prefix `products/` dan `qris/` yang boleh disajikan publik.
 * Prefix `proofs/` selalu ditolak di sini dan hanya lewat route ber-otorisasi.
 */
async function servePublicObject(c: Context<AppEnv>, prefix: string): Promise<Response> {
	const rawKey = c.req.param('key') ?? '';
	const key = sanitizeFileKey(rawKey);
	if (!key) return fail(c, 404, 'NOT_FOUND', 'Aset tidak ditemukan.');

	const object = await c.env.BUCKET.get(`${prefix}${key}`);
	if (!object) return fail(c, 404, 'NOT_FOUND', 'Aset tidak ditemukan.');

	const headers = new Headers();
	headers.set('Content-Type', object.httpMetadata?.contentType ?? 'application/octet-stream');
	headers.set('Cache-Control', 'public, max-age=31536000, immutable');
	headers.set('X-Content-Type-Options', 'nosniff');
	headers.set('ETag', object.httpEtag);
	return new Response(object.body, { status: 200, headers });
}

fileRoutes.get('/files/products/:key', (c) => servePublicObject(c, 'products/'));
fileRoutes.get('/files/qris/:key', (c) => servePublicObject(c, 'qris/'));

export default fileRoutes;
