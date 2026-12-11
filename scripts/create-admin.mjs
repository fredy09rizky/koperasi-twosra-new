#!/usr/bin/env node
/**
 * Buat (atau ganti) akun admin Koperasi TWOSRA.
 *
 * Pemakaian:
 *   node scripts/create-admin.mjs <username> <password>
 *   node scripts/create-admin.mjs <username> <password> --json
 *
 * Output default: satu statement SQL `INSERT OR REPLACE` siap dijalankan:
 *   npx wrangler d1 execute koperasi_db --remote --command "<output>"
 *
 * `--json` hanya mencetak hash password (format sama dengan apps/api).
 *
 * Catatan: INSERT OR REPLACE mengganti baris lama, sehingga password diganti
 * dan sesi aktif lama otomatis berakhir (kolom session ikut ter-reset).
 */

import { webcrypto } from 'node:crypto';

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BITS = 256;
const PASSWORD_MIN_LENGTH = 10;

function base64Url(bytes) {
	return Buffer.from(bytes).toString('base64url');
}

async function hashPassword(password) {
	const salt = webcrypto.getRandomValues(new Uint8Array(SALT_BYTES));
	const keyMaterial = await webcrypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(password),
		'PBKDF2',
		false,
		['deriveBits']
	);
	const bits = await webcrypto.subtle.deriveBits(
		{ name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
		keyMaterial,
		HASH_BITS
	);
	const hash = new Uint8Array(bits);
	return `pbkdf2$sha256$${PBKDF2_ITERATIONS}$${base64Url(salt)}$${base64Url(hash)}`;
}

function escapeSql(value) {
	return String(value).replace(/'/g, "''");
}

function validatePassword(password) {
	if (password.length < PASSWORD_MIN_LENGTH) {
		throw new Error(`Password minimal ${PASSWORD_MIN_LENGTH} karakter.`);
	}
	if (!/[A-Za-z]/.test(password)) {
		throw new Error('Password harus mengandung huruf.');
	}
	if (!/\d/.test(password)) {
		throw new Error('Password harus mengandung angka.');
	}
}

function printUsage() {
	console.error('Pemakaian: node scripts/create-admin.mjs <username> <password> [--json]');
}

async function main() {
	const args = process.argv.slice(2);
	const jsonOnly = args.includes('--json');
	const positional = args.filter((arg) => arg !== '--json');

	if (positional.length !== 2) {
		printUsage();
		process.exit(1);
	}

	const [rawUsername, rawPassword] = positional;
	const username = String(rawUsername ?? '').trim();
	const password = String(rawPassword ?? '');

	if (!username) {
		console.error('Username wajib diisi.');
		process.exit(1);
	}
	if (username.length > 60) {
		console.error('Username maksimal 60 karakter.');
		process.exit(1);
	}
	try {
		validatePassword(password);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}

	const hash = await hashPassword(password);
	if (jsonOnly) {
		console.log(hash);
		return;
	}

	console.log(
		`INSERT OR REPLACE INTO admin_users (username, password_hash) VALUES ('${escapeSql(username)}', '${escapeSql(hash)}');`
	);
}

main().catch((error) => {
	console.error('Gagal membuat akun admin:', error instanceof Error ? error.message : error);
	process.exit(1);
});
