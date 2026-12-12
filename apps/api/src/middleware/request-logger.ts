import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types';
import { createLogger } from '../lib/logger';
import { randomHex } from '../lib/crypto';

/** Sembunyikan token rahasia yang muncul di path agar tidak masuk log. */
export function sanitizeRequestPath(path: string): string {
	return path
		.replace(/^\/api\/orders\/[^/]+/, '/api/orders/:lookupToken')
		.replace(/^\/api\/verify\/[^/]+/, '/api/verify/:verificationToken');
}

/** Log satu baris terstruktur per request (metode, path aman, status, durasi). */
export function requestLogger(): MiddlewareHandler<AppEnv> {
	return async (c, next) => {
		const logger = createLogger(c.env);
		const requestId = randomHex(8);
		const startedAt = Date.now();
		c.set('requestId', requestId);
		c.header('x-request-id', requestId);

		try {
			await next();
		} finally {
			// `finally` memastikan request logging tetap terjadi walau handler melempar error.
			logger.info('http', {
				requestId,
				method: c.req.method,
				path: sanitizeRequestPath(c.req.path),
				status: c.res?.status ?? 500,
				durationMs: Date.now() - startedAt
			});
		}
	};
}
