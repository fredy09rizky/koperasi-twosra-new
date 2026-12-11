import type { Context } from 'hono';
import type { ApiErrorCode } from '@koperasi/shared';
import type { AppEnv } from '../types';

export type { ApiErrorCode };

export type ApiStatus = 200 | 201 | 400 | 401 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 500 | 502 | 503;

/** Envelope sukses `{ success: true, data }`. */
export function ok<T>(c: Context<AppEnv>, data: T, status: ApiStatus = 200): Response {
	return c.json({ success: true as const, data }, status);
}

/** Envelope gagal `{ success: false, code, message, fieldErrors? }`. */
export function fail(
	c: Context<AppEnv>,
	status: ApiStatus,
	code: ApiErrorCode,
	message: string,
	fieldErrors?: Record<string, string>,
	extra?: Record<string, unknown>
): Response {
	const body: Record<string, unknown> = { success: false, code, message };
	if (fieldErrors && Object.keys(fieldErrors).length > 0) body.fieldErrors = fieldErrors;
	if (extra) Object.assign(body, extra);
	return c.json(body, status);
}

/** Baca body JSON; null bila body bukan JSON yang valid. */
export async function readJson(c: Context<AppEnv>): Promise<unknown> {
	try {
		return (await c.req.json()) as unknown;
	} catch {
		return null;
	}
}

/** IP klien dari header Cloudflare, dengan fallback aman untuk dev lokal. */
export function getClientIp(c: Context<AppEnv>): string {
	const connectingIp = c.req.header('cf-connecting-ip');
	if (connectingIp && connectingIp.trim()) return connectingIp.trim();
	const forwarded = c.req.header('x-forwarded-for');
	if (forwarded) {
		const first = forwarded.split(',')[0];
		if (first && first.trim()) return first.trim();
	}
	const realIp = c.req.header('x-real-ip');
	return realIp && realIp.trim() ? realIp.trim() : 'unknown';
}

/** Ringkas User-Agent agar aman disimpan di DB/log. */
export function describeDevice(c: Context<AppEnv>): string {
	const ua = (c.req.header('user-agent') ?? '').trim();
	if (!ua) return 'Unknown Device';
	return ua.slice(0, 180);
}
