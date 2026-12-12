import { ADMIN_SESSION_SECONDS } from '../lib/constants';
import { deleteCookie, setCookie } from 'hono/cookie';
import { sign } from 'hono/jwt';
import type { Context } from 'hono';
import {
	formatWibDateTime,
	type AdminSessionDto,
	type ChangePasswordInput,
	type LoginInput
} from '@koperasi/shared';
import type { AppEnv, Bindings } from '../types';
import { ADMIN_COOKIE_NAME } from '../lib/constants';
import { hashPassword, verifyPassword } from '../lib/crypto';
import { resolveJwtSecret } from '../lib/env';
import { nowSql, sqlToIso } from '../lib/time';
import { generateSessionId } from '../lib/ids';
import type { TelegramNotifier } from '../lib/telegram';
import { notifyAdminEvent } from '../lib/telegram';
import { insertAuditLogSafe } from '../db/audit';
import {
	clearAdminSession,
	findAdminByUsername,
	getAdminSession,
	recordAdminLogin,
	updateAdminPassword
} from '../db/admin-users';
import { failure, type ServiceResult } from './result';

const LOGIN_FAILED_MESSAGE = 'Username atau password salah.';

/** Hash dummy agar waktu respons login untuk username tak dikenal setara dengan verifikasi asli. */
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
	dummyHashPromise ??= hashPassword('twosra-dummy-password-for-timing');
	return dummyHashPromise;
}

export async function signAdminToken(env: Bindings, username: string, sessionId: string): Promise<string> {
	const secret = resolveJwtSecret(env);
	return sign(
		{
			sub: username,
			role: 'admin',
			sid: sessionId,
			exp: Math.floor(Date.now() / 1000) + ADMIN_SESSION_SECONDS
		},
		secret,
		'HS256'
	);
}

export function setSessionCookie(c: Context<AppEnv>, token: string): void {
	setCookie(c, ADMIN_COOKIE_NAME, token, {
		httpOnly: true,
		secure: true,
		sameSite: 'Strict',
		path: '/',
		maxAge: ADMIN_SESSION_SECONDS
	});
}

export function clearSessionCookie(c: Context<AppEnv>): void {
	deleteCookie(c, ADMIN_COOKIE_NAME, { path: '/', secure: true, sameSite: 'Strict' });
}

type LoginParams = {
	db: D1Database;
	env: Bindings;
	input: LoginInput;
	ip: string;
	device: string;
	notify: TelegramNotifier;
	now?: Date;
};

export async function login(
	params: LoginParams
): Promise<ServiceResult<{ token: string; session: AdminSessionDto }>> {
	const { db, env, input, ip, device, notify } = params;
	const now = params.now ?? new Date();
	const nowText = nowSql(now);

	const admin = await findAdminByUsername(db, input.username.trim());
	if (!admin) {
		// Tetap lakukan PBKDF2 agar timing tidak membocorkan apakah username ada.
		await verifyPassword(input.password, await getDummyHash());
		await recordLoginFailure(db, input.username, ip, nowText);
		notify('Security', 'Login admin gagal', [
			`Username: ${input.username}`,
			`IP: ${ip}`,
			`Waktu: ${formatWibDateTime(now.toISOString())} WIB`
		]);
		return failure(401, 'UNAUTHORIZED', LOGIN_FAILED_MESSAGE);
	}

	const valid = await verifyPassword(input.password, admin.password_hash);
	if (!valid) {
		await recordLoginFailure(db, input.username, ip, nowText);
		notify('Security', 'Login admin gagal', [
			`Username: ${input.username}`,
			`IP: ${ip}`,
			`Waktu: ${formatWibDateTime(now.toISOString())} WIB`
		]);
		return failure(401, 'UNAUTHORIZED', LOGIN_FAILED_MESSAGE);
	}

	const sessionId = generateSessionId();
	await recordAdminLogin(db, admin.username, sessionId, ip, device, nowText);
	await insertAuditLogSafe(db, {
		actor: admin.username,
		action: 'LOGIN_SUCCESS',
		target: 'admin_session',
		detail: null,
		ip,
		nowSql: nowText
	});
	notifyAdminEvent(notify, 'Admin login', [
		`Username: ${admin.username}`,
		`IP: ${ip}`,
		`Perangkat: ${device}`,
		`Waktu: ${formatWibDateTime(now.toISOString())} WIB`
	]);

	const token = await signAdminToken(env, admin.username, sessionId);
	return {
		ok: true,
		data: {
			token,
			session: { username: admin.username, last_login_at: sqlToIso(nowText) ?? now.toISOString() }
		}
	};
}

async function recordLoginFailure(
	db: D1Database,
	username: string,
	ip: string,
	nowText: string
): Promise<void> {
	try {
		await insertAuditLogSafe(db, {
			actor: username || 'unknown',
			action: 'LOGIN_FAILED',
			target: 'admin_session',
			detail: null,
			ip,
			nowSql: nowText
		});
	} catch {
		// Audit tidak boleh menggagalkan respons login.
	}
}

export async function logout(
	db: D1Database,
	username: string,
	sessionId: string,
	ip: string,
	now: Date = new Date()
): Promise<ServiceResult<{ ok: true }>> {
	await clearAdminSession(db, username, sessionId);
	await insertAuditLogSafe(db, {
		actor: username,
		action: 'LOGOUT',
		target: 'admin_session',
		detail: null,
		ip,
		nowSql: nowSql(now)
	});
	return { ok: true, data: { ok: true } };
}

export async function getSession(db: D1Database, username: string): Promise<ServiceResult<AdminSessionDto>> {
	const row = await getAdminSession(db, username);
	if (!row) return failure(404, 'NOT_FOUND', 'Akun admin tidak ditemukan.');
	return {
		ok: true,
		data: { username: row.username, last_login_at: sqlToIso(row.last_login_at) }
	};
}

type ChangePasswordParams = {
	db: D1Database;
	username: string;
	input: ChangePasswordInput;
	ip: string;
	notify: TelegramNotifier;
	now?: Date;
};

export async function changePassword(params: ChangePasswordParams): Promise<ServiceResult<{ ok: true }>> {
	const { db, username, input, ip, notify } = params;
	const nowText = nowSql(params.now ?? new Date());
	const admin = await findAdminByUsername(db, username);
	if (!admin) return failure(404, 'NOT_FOUND', 'Akun admin tidak ditemukan.');

	const valid = await verifyPassword(input.current_password, admin.password_hash);
	if (!valid) {
		// 422 (bukan 401) agar frontend tidak menganggap sesi admin berakhir.
		return failure(422, 'VALIDATION_ERROR', 'Password lama tidak sesuai.', {
			current_password: 'Password lama tidak sesuai'
		});
	}

	const newHash = await hashPassword(input.new_password);
	await updateAdminPassword(db, username, newHash);
	await insertAuditLogSafe(db, {
		actor: username,
		action: 'PASSWORD_CHANGE',
		target: 'admin_user',
		detail: null,
		ip,
		nowSql: nowText
	});
	notifyAdminEvent(notify, 'Password admin diubah', [
		`Username: ${username}`,
		`Semua sesi lama diakhiri. Admin wajib login ulang.`
	]);
	return { ok: true, data: { ok: true } };
}
