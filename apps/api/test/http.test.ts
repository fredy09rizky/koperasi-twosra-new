import { describe, expect, it } from 'vitest';
import app from '../src/index';
import type { Bindings } from '../src/types';

const ENV = { ENVIRONMENT: 'test', JWT_SECRET: 'x'.repeat(40) } as Bindings;
const EXECUTION_CTX = {} as ExecutionContext;

type ErrorBody = { success: boolean; code: string; message: string };
type HealthBody = { success: boolean; data: { ok: boolean; time: string; environment: string } };

describe('wiring HTTP Hono', () => {
	it('GET /api/health mengembalikan envelope sukses + header keamanan', async () => {
		const response = await app.fetch(
			new Request('https://koperasi.example.com/api/health'),
			ENV,
			EXECUTION_CTX
		);
		expect(response.status).toBe(200);
		const body = (await response.json()) as HealthBody;
		expect(body.success).toBe(true);
		expect(body.data.ok).toBe(true);
		expect(body.data.environment).toBe('test');
		expect(body.data.time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		expect(response.headers.get('x-frame-options')).toBe('DENY');
		expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
	});

	it('POST /api/orders tanpa Origin/Referer ditolak CSRF sebelum menyentuh DB', async () => {
		const response = await app.fetch(
			new Request('https://koperasi.example.com/api/orders', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			}),
			ENV,
			EXECUTION_CTX
		);
		expect(response.status).toBe(403);
		const body = (await response.json()) as ErrorBody;
		expect(body.success).toBe(false);
		expect(body.code).toBe('CSRF_REJECTED');
	});

	it('admin tanpa cookie sesi ditolak 401 UNAUTHORIZED', async () => {
		const response = await app.fetch(
			new Request('https://koperasi.example.com/api/admin/session'),
			ENV,
			EXECUTION_CTX
		);
		expect(response.status).toBe(401);
		const body = (await response.json()) as ErrorBody;
		expect(body.code).toBe('UNAUTHORIZED');
	});

	it('endpoint API tidak dikenal mengembalikan envelope 404', async () => {
		const response = await app.fetch(
			new Request('https://koperasi.example.com/api/tidak-ada'),
			ENV,
			EXECUTION_CTX
		);
		expect(response.status).toBe(404);
		const body = (await response.json()) as ErrorBody;
		expect(body.code).toBe('NOT_FOUND');
	});

	it('environment tidak valid menghasilkan 500 generik', async () => {
		const response = await app.fetch(
			new Request('https://koperasi.example.com/api/health'),
			{} as Bindings,
			EXECUTION_CTX
		);
		expect(response.status).toBe(500);
		const body = (await response.json()) as ErrorBody;
		expect(body.code).toBe('INTERNAL_ERROR');
		expect(body.message).not.toContain('JWT_SECRET');
	});
});
