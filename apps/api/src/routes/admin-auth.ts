import { Hono } from 'hono';
import { changePasswordSchema, loginSchema, toFieldErrors } from '@koperasi/shared';
import type { AppEnv } from '../types';
import { describeDevice, fail, getClientIp, ok, readJson } from '../lib/http';
import { enforceRateLimit } from '../lib/rate-limit';
import { createTelegramNotifier } from '../lib/telegram';
import {
	changePassword,
	clearSessionCookie,
	getSession,
	login,
	logout,
	setSessionCookie
} from '../services/auth';
import { respondFailure } from './helpers';

const adminAuthRoutes = new Hono<AppEnv>();

adminAuthRoutes.post('/login', async (c) => {
	const limited = await enforceRateLimit(c, 'admin-login');
	if (limited) return limited;

	const parsed = loginSchema.safeParse(await readJson(c));
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Data login tidak valid.', toFieldErrors(parsed.error));
	}

	const result = await login({
		db: c.env.DB,
		env: c.env,
		input: parsed.data,
		ip: getClientIp(c),
		device: describeDevice(c),
		notify: createTelegramNotifier(c)
	});
	if (!result.ok) return respondFailure(c, result);

	setSessionCookie(c, result.data.token);
	return ok(c, result.data.session);
});

adminAuthRoutes.post('/logout', async (c) => {
	const result = await logout(c.env.DB, c.get('adminUsername'), c.get('adminSessionId'), getClientIp(c));
	clearSessionCookie(c);
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminAuthRoutes.get('/session', async (c) => {
	const result = await getSession(c.env.DB, c.get('adminUsername'));
	if (!result.ok) return respondFailure(c, result);
	return ok(c, result.data);
});

adminAuthRoutes.post('/password', async (c) => {
	const parsed = changePasswordSchema.safeParse(await readJson(c));
	if (!parsed.success) {
		return fail(c, 422, 'VALIDATION_ERROR', 'Data password tidak valid.', toFieldErrors(parsed.error));
	}

	const result = await changePassword({
		db: c.env.DB,
		username: c.get('adminUsername'),
		input: parsed.data,
		ip: getClientIp(c),
		notify: createTelegramNotifier(c)
	});
	if (!result.ok) return respondFailure(c, result);

	clearSessionCookie(c);
	return ok(c, result.data);
});

export default adminAuthRoutes;
