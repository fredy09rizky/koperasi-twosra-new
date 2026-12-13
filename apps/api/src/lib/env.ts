import type { Bindings } from '../types';

/** Error konfigurasi environment; ditangkap lapisan HTTP menjadi 500 generik. */
export class EnvConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'EnvConfigError';
	}
}

const MIN_JWT_SECRET_LENGTH = 32;

/** Nilai contoh/placeholder yang tidak boleh dipakai di production. */
const PLACEHOLDER_SECRET_PATTERN = /ganti-dengan|changeme|change-me|example|placeholder|secret-acak/i;

/** Kumpulkan masalah konfigurasi environment tanpa melempar error (mudah diuji). */
export function collectEnvProblems(env: Bindings): string[] {
	const problems: string[] = [];
	const environment = String(env.ENVIRONMENT ?? '').trim();
	if (!environment) problems.push('ENVIRONMENT wajib diisi');

	const secret = String(env.JWT_SECRET ?? '').trim();
	if (!secret) problems.push('JWT_SECRET wajib diisi');
	else if (secret.length < MIN_JWT_SECRET_LENGTH) {
		problems.push(`JWT_SECRET minimal ${MIN_JWT_SECRET_LENGTH} karakter`);
	} else if (environment === 'production' && PLACEHOLDER_SECRET_PATTERN.test(secret)) {
		// Nilai contoh di .dev.vars.example juga >= 32 karakter, jadi panjang saja tidak cukup.
		problems.push('JWT_SECRET masih memakai nilai contoh; buat secret acak baru');
	}

	return problems;
}

/** Validasi environment saat request pertama; konfigurasi salah langsung gagal keras. */
export function validateEnv(env: Bindings): void {
	const problems = collectEnvProblems(env);
	if (problems.length > 0) {
		throw new EnvConfigError(`Konfigurasi environment tidak valid: ${problems.join('; ')}`);
	}
}

export function environmentOf(env: Pick<Bindings, 'ENVIRONMENT'>): string {
	return String(env.ENVIRONMENT ?? 'development').trim() || 'development';
}

/** Nama merek dari env; dipakai `GET /api/store` sebagai `app_name`. */
export function appNameOf(env: Bindings): string {
	return String(env.APP_NAME ?? 'Koperasi TWOSRA').trim() || 'Koperasi TWOSRA';
}

export function resolveJwtSecret(env: Bindings): string {
	const secret = String(env.JWT_SECRET ?? '').trim();
	if (secret.length < MIN_JWT_SECRET_LENGTH) {
		throw new EnvConfigError(`JWT_SECRET minimal ${MIN_JWT_SECRET_LENGTH} karakter`);
	}
	return secret;
}
