import type { Context } from 'hono';
import type { AppEnv } from '../types';
import { RATE_LIMITS, type RateLimitNamespace } from './constants';
import { fail, getClientIp } from './http';

export type RateLimitDecision =
	{ allowed: true; remaining: number } | { allowed: false; retryAfterSeconds: number };

/**
 * Kunci bucket rate limit.
 * `subject` biasanya IP; endpoint baca memakai `IP:token` agar siswa di balik NAT
 * sekolah punya kuota masing-masing.
 */
export function rateLimitKey(namespace: RateLimitNamespace, subject: string): string {
	return `${namespace}:${subject}`;
}

/**
 * Fixed-window limiter di D1, aman untuk banyak isolate karena satu statement
 * atomik (`INSERT ... ON CONFLICT ... RETURNING`).
 */
export async function consumeRateLimit(
	db: D1Database,
	namespace: RateLimitNamespace,
	subject: string,
	now: Date = new Date()
): Promise<RateLimitDecision> {
	const config = RATE_LIMITS[namespace];
	const nowSeconds = Math.floor(now.getTime() / 1000);
	const resetAt = nowSeconds + config.windowSeconds;

	const row = await db
		.prepare(
			`INSERT INTO rate_limit_windows (key, count, reset_at) VALUES (?, 1, ?)
			 ON CONFLICT(key) DO UPDATE SET
			 	count = CASE WHEN rate_limit_windows.reset_at <= ? THEN 1 ELSE rate_limit_windows.count + 1 END,
			 	reset_at = CASE WHEN rate_limit_windows.reset_at <= ? THEN ? ELSE rate_limit_windows.reset_at END
			 RETURNING count, reset_at`
		)
		.bind(rateLimitKey(namespace, subject), resetAt, nowSeconds, nowSeconds, resetAt)
		.first<{ count: number; reset_at: number }>();

	if (!row) return { allowed: true, remaining: config.limit };
	const count = Number(row.count);
	const storedResetAt = Number(row.reset_at);
	const retryAfterSeconds = Math.max(1, storedResetAt - nowSeconds);
	if (count > config.limit) return { allowed: false, retryAfterSeconds };
	return { allowed: true, remaining: Math.max(0, config.limit - count) };
}

/** Jalankan rate limit untuk request; hasil `null` berarti boleh lanjut. */
export async function enforceRateLimit(
	c: Context<AppEnv>,
	namespace: RateLimitNamespace,
	subject?: string
): Promise<Response | null> {
	const decision = await consumeRateLimit(c.env.DB, namespace, subject ?? getClientIp(c));
	if (decision.allowed) return null;
	c.header('Retry-After', String(decision.retryAfterSeconds));
	return fail(c, 429, 'RATE_LIMITED', 'Terlalu banyak permintaan. Silakan coba lagi nanti.', undefined, {
		retry_after_seconds: decision.retryAfterSeconds
	});
}

/** Hapus window kedaluwarsa (dipanggil cron berkala). */
export async function purgeExpiredRateLimits(db: D1Database, now: Date = new Date()): Promise<number> {
	const nowSeconds = Math.floor(now.getTime() / 1000);
	const result = await db
		.prepare('DELETE FROM rate_limit_windows WHERE reset_at <= ?')
		.bind(nowSeconds)
		.run();
	return Number(result.meta.changes ?? 0);
}
