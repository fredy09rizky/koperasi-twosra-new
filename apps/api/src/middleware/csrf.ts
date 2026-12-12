import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types';
import { timingSafeEqualText } from '../lib/crypto';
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
 * Caller non-browser boleh memakai header `x-internal-key` yang cocok dengan
 * `INTERNAL_WEBHOOK_KEY`.
 */
export function csrfMiddleware(): MiddlewareHandler<AppEnv> {
	return async (c, next) => {
		if (!MUTATING_METHODS.has(c.req.method)) {
			await next();
			return;
		}

		const internalKey = String(c.env.INTERNAL_WEBHOOK_KEY ?? '').trim();
		const providedKey = String(c.req.header('x-internal-key') ?? '').trim();
		if (internalKey.length > 0 && timingSafeEqualText(providedKey, internalKey)) {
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
