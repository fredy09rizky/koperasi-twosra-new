import { getCookie } from 'hono/cookie';
import { verify } from 'hono/jwt';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types';
import { ADMIN_COOKIE_NAME } from '../lib/constants';
import { resolveJwtSecret } from '../lib/env';
import { fail } from '../lib/http';
import { createLogger } from '../lib/logger';

const LOGIN_PATH = '/api/admin/login';

type AdminSessionRow = {
	username: string;
	active_session_id: string | null;
};

function readPayloadString(payload: unknown, key: string): string {
	if (typeof payload !== 'object' || payload === null) return '';
	const value = (payload as Record<string, unknown>)[key];
	return typeof value === 'string' ? value : '';
}

/**
 * Autentikasi admin: JWT cookie valid + `admin_users.active_session_id` cocok.
 * Satu akun hanya punya satu sesi aktif; login baru menendang sesi lama
 * dengan `401 SESSION_REPLACED`.
 */
export function requireAdmin(): MiddlewareHandler<AppEnv> {
	return async (c, next) => {
		if (c.req.path === LOGIN_PATH) {
			await next();
			return;
		}

		const logger = createLogger(c.env);
		const token = getCookie(c, ADMIN_COOKIE_NAME);
		if (!token) {
			return fail(
				c,
				401,
				'UNAUTHORIZED',
				'Sesi tidak valid atau sudah berakhir. Silakan login kembali.'
			);
		}

		let secret: string;
		try {
			secret = resolveJwtSecret(c.env);
		} catch {
			logger.error('JWT_SECRET tidak valid saat verifikasi sesi admin');
			return fail(c, 500, 'INTERNAL_ERROR', 'Konfigurasi server tidak valid.');
		}

		let payload: unknown;
		try {
			payload = await verify(token, secret, 'HS256');
		} catch {
			return fail(
				c,
				401,
				'UNAUTHORIZED',
				'Sesi tidak valid atau sudah berakhir. Silakan login kembali.'
			);
		}

		const username = readPayloadString(payload, 'sub');
		const sessionId = readPayloadString(payload, 'sid');
		if (!username || !sessionId) {
			return fail(
				c,
				401,
				'UNAUTHORIZED',
				'Sesi tidak valid atau sudah berakhir. Silakan login kembali.'
			);
		}

		let row: AdminSessionRow | null;
		try {
			row = await c.env.DB.prepare(
				'SELECT username, active_session_id FROM admin_users WHERE username = ?'
			)
				.bind(username)
				.first<AdminSessionRow>();
		} catch (error) {
			logger.error('Gagal memeriksa sesi admin', {
				error: error instanceof Error ? error.message : String(error)
			});
			return fail(c, 401, 'UNAUTHORIZED', 'Sesi tidak dapat diverifikasi.');
		}

		if (!row) {
			return fail(
				c,
				401,
				'UNAUTHORIZED',
				'Sesi tidak valid atau sudah berakhir. Silakan login kembali.'
			);
		}
		if (!row.active_session_id || row.active_session_id !== sessionId) {
			return fail(
				c,
				401,
				'SESSION_REPLACED',
				'Sesi berakhir karena akun ini login di perangkat lain. Silakan login kembali.'
			);
		}

		c.set('adminUsername', username);
		c.set('adminSessionId', sessionId);
		await next();
	};
}
