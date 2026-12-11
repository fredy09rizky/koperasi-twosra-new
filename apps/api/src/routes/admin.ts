import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { fail, ok } from '../lib/http';
import { enforceRateLimit } from '../lib/rate-limit';
import { getAdminStats } from '../services/stats';
import { resolveImageAllowedDomains } from '../services/image-optimizer';
import adminAuthRoutes from './admin-auth';
import adminOrderRoutes from './admin-orders';
import adminProductRoutes from './admin-products';
import adminSettingsRoutes from './admin-settings';

const adminRoutes = new Hono<AppEnv>();

// Mutasi admin dibatasi 240 / 10 menit / IP (docs/API.md §8). Login punya limiter sendiri.
adminRoutes.use('*', async (c, next) => {
	if (c.req.method !== 'GET' && c.req.path !== '/api/admin/login') {
		const limited = await enforceRateLimit(c, 'admin-mutate');
		if (limited) return limited;
	}
	await next();
});

adminRoutes.route('/', adminAuthRoutes);
adminRoutes.route('/orders', adminOrderRoutes);
adminRoutes.route('/products', adminProductRoutes);
adminRoutes.route('/settings', adminSettingsRoutes);

adminRoutes.get('/stats', async (c) => {
	const result = await getAdminStats(c.env.DB, c.req.query('from'), c.req.query('to'));
	if (!result) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Rentang tanggal statistik tidak valid.', {
			from: 'Gunakan format YYYY-MM-DD dan pastikan awal sebelum akhir'
		});
	}
	return ok(c, result);
});

adminRoutes.get('/image-policy', (c) => {
	return ok(c, { allowed_domains: resolveImageAllowedDomains(c.env) });
});

export default adminRoutes;
