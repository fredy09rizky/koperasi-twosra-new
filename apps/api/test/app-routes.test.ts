import { describe, expect, it } from 'vitest';
import { app } from '../src/index';

type RouteEntry = { path: string; method: string };

/** Daftar endpoint wajib menurut docs/API.md §3–§4 + endpoint internal yang diminta. */
const EXPECTED_ROUTES: readonly [method: string, path: string][] = [
	['GET', '/api/health'],
	['GET', '/api/products'],
	['GET', '/api/store'],
	['GET', '/api/image-optimize'],
	['GET', '/api/verify/:verificationToken'],
	['POST', '/api/orders'],
	['GET', '/api/orders/:lookupToken'],
	['POST', '/api/orders/:lookupToken/proof'],
	['GET', '/api/orders/:lookupToken/proof'],
	['POST', '/api/orders/:lookupToken/cancel'],
	['GET', '/api/files/products/:key'],
	['GET', '/api/files/qris/:key'],
	['POST', '/api/admin/login'],
	['POST', '/api/admin/logout'],
	['GET', '/api/admin/session'],
	['POST', '/api/admin/password'],
	['GET', '/api/admin/orders'],
	['GET', '/api/admin/orders/export.csv'],
	['GET', '/api/admin/orders/:id'],
	['GET', '/api/admin/orders/:id/proof'],
	['POST', '/api/admin/orders/:id/approve'],
	['POST', '/api/admin/orders/:id/reject'],
	['POST', '/api/admin/orders/:id/pickup'],
	['GET', '/api/admin/products'],
	['POST', '/api/admin/products'],
	['POST', '/api/admin/products/image'],
	['PUT', '/api/admin/products/:id'],
	['DELETE', '/api/admin/products/:id'],
	['GET', '/api/admin/settings'],
	['PUT', '/api/admin/settings'],
	['POST', '/api/admin/settings/qris-image'],
	['DELETE', '/api/admin/settings/qris-image'],
	['POST', '/api/admin/settings/validate-qris'],
	['GET', '/api/admin/stats'],
	['GET', '/api/admin/image-policy']
];

describe('peta rute Hono', () => {
	it('semua endpoint kontrak terdaftar', () => {
		const routes = (app as unknown as { routes: RouteEntry[] }).routes;
		const registered = new Set(routes.map((route) => `${route.method} ${route.path}`));
		const missing = EXPECTED_ROUTES.filter(([method, path]) => !registered.has(`${method} ${path}`)).map(
			([method, path]) => `${method} ${path}`
		);

		expect(missing).toEqual([]);
		expect(routes.length).toBeGreaterThanOrEqual(EXPECTED_ROUTES.length);
	});
});
