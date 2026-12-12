import { Hono } from 'hono';
import type { AppEnv, Bindings } from './types';
import { validateEnv } from './lib/env';
import { fail } from './lib/http';
import { createLogger, errorMessage } from './lib/logger';
import { csrfMiddleware } from './middleware/csrf';
import { requireAdmin } from './middleware/auth';
import { requestLogger, sanitizeRequestPath } from './middleware/request-logger';
import publicRoutes from './routes/public';
import orderRoutes from './routes/orders';
import fileRoutes from './routes/files';
import adminRoutes from './routes/admin';
import { runCleanup } from './services/cleanup';

const app = new Hono<AppEnv>();

/** Validasi environment sekali di request pertama (fail-fast, pesan generik ke klien). */
app.use('/api/*', async (c, next) => {
	try {
		validateEnv(c.env);
	} catch (error) {
		createLogger(c.env).error('Konfigurasi environment tidak valid', { error: errorMessage(error) });
		return fail(c, 500, 'INTERNAL_ERROR', 'Konfigurasi server tidak valid.');
	}
	await next();
});

app.use('/api/*', requestLogger());

/** Header keamanan untuk semua respons /api/*. */
app.use('/api/*', async (c, next) => {
	await next();
	c.header('X-Content-Type-Options', 'nosniff');
	c.header('X-Frame-Options', 'DENY');
	c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
	c.header('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
	c.header('Cross-Origin-Opener-Policy', 'same-origin');
	c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
	if (new URL(c.req.url).protocol === 'https:') {
		c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
	}
	// Respons JSON API tidak boleh disimpan cache bersama (berisi data pesanan bertoken).
	// Route aset publik dan optimasi gambar mengatur Cache-Control sendiri.
	if (!c.res.headers.has('Cache-Control')) {
		c.header('Cache-Control', 'no-store');
	}
});

app.use('/api/*', csrfMiddleware());
app.use('/api/admin/*', requireAdmin());

app.route('/api', publicRoutes);
app.route('/api', orderRoutes);
app.route('/api', fileRoutes);
app.route('/api/admin', adminRoutes);

app.notFound((c) => {
	if (c.req.path.startsWith('/api/')) {
		return fail(c, 404, 'NOT_FOUND', 'Endpoint tidak ditemukan.');
	}
	return c.text('Not Found', 404);
});

app.onError((error, c) => {
	createLogger(c.env).error('Error tidak tertangani', {
		error: errorMessage(error),
		path: sanitizeRequestPath(c.req.path),
		requestId: c.get('requestId'),
		method: c.req.method
	});
	return fail(c, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server. Silakan coba lagi.');
});

/** Cron tiap 10 menit: kedaluwarsakan pesanan, lepas stok, bersihkan tabel housekeeping. */
async function scheduled(controller: ScheduledController, env: Bindings): Promise<void> {
	const logger = createLogger(env);
	try {
		validateEnv(env);
	} catch (error) {
		logger.error('Cron dibatalkan: konfigurasi environment tidak valid', {
			error: errorMessage(error)
		});
		return;
	}

	try {
		const report = await runCleanup(env.DB, new Date(controller.scheduledTime));
		logger.info('Cron cleanup selesai', {
			expiredOrders: report.expired_orders,
			releasedReservations: report.released_reservations,
			rateLimitRows: report.rate_limit_rows,
			auditRows: report.audit_rows
		});
	} catch (error) {
		logger.error('Cron cleanup gagal', { error: errorMessage(error) });
	}
}

export { app };

export default {
	fetch: app.fetch,
	scheduled
};
