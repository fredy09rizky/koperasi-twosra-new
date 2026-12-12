import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types';
import { fail } from '../lib/http';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function safeOrigin(value: string | undefined): string | null {
	if (!value) return null;
	try {
		const url = new URL(value);
		return url.origin;
	} catch {
		return null;
	}
}

/**
 * CSRF berbasis Origin/Referer untuk semua request mutating.
 * Tidak ada bypass header: satu-satunya pemanggil mutating adalah browser UI sendiri
 * (cron tidak memanggil HTTP, jadi tidak butuh pengecualian).
 */
export function csrfMiddleware(): MiddlewareHandler<AppEnv> {
	return async (c, next) => {
		if (!MUTATING_METHODS.has(c.req.method)) {
			await next();
			return;
		}

		const origin = c.req.header('origin');
		const referer = c.req.header('referer');
		const requestOrigin = new URL(c.req.url).origin;
		const sourceOrigin = origin ? safeOrigin(origin) : safeOrigin(referer);

		if (!sourceOrigin || sourceOrigin !== requestOrigin) {
			return fail(
				c,
				403,
				'CSRF_REJECTED',
				'Permintaan ditolak: asal permintaan tidak valid. Muat ulang halaman lalu coba lagi.'
			);
		}

		await next();
	};
}
