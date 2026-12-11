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

		await next();

		const durationMs = Date.now() - startedAt;
		c.header('x-request-id', requestId);
		logger.info('http', {
			requestId,
			method: c.req.method,
			path: sanitizeRequestPath(c.req.path),
			status: c.res.status,
			durationMs
		});
	};
}
