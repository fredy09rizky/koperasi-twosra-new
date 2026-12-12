#!/usr/bin/env node
/**
 * Buat (atau ganti) akun admin Koperasi TWOSRA.
 *
 * Pemakaian:
 *   node scripts/create-admin.mjs <username> <password>
 *   node scripts/create-admin.mjs <username> <password> --json
 *   node scripts/create-admin.mjs <username>            (password dibaca dari stdin)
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
	console.error('Pemakaian: node scripts/create-admin.mjs <username> [password] [--json]');
	console.error('Bila password tidak ditulis di argumen, nilainya dibaca dari stdin');
	console.error('(atau dari env KOPERASI_ADMIN_PASSWORD) agar tidak tersimpan di shell history.');
}

/** Baca seluruh stdin; dipakai agar password tidak wajib tampil di argumen CLI. */
function readStdin() {
	return new Promise((resolve) => {
		let data = '';
		process.stdin.setEncoding('utf8');
		process.stdin.on('data', (chunk) => {
			data += chunk;
		});
		process.stdin.on('end', () => resolve(data));
	});
}

/** Prompt password tanpa menampilkan karakter (TTY interaktif). */
function promptHidden(label) {
	return new Promise((resolve) => {
		process.stdout.write(label);
		const stdin = process.stdin;
		stdin.setRawMode(true);
		stdin.resume();
		let value = '';
		const onData = (buffer) => {
			for (const char of buffer.toString('utf8')) {
				if (char === '\r' || char === '\n') {
					stdin.setRawMode(false);
					stdin.pause();
					stdin.removeListener('data', onData);
					process.stdout.write('\n');
					resolve(value);
					return;
				}
				if (char === '\u0003') {
					process.stdout.write('\n');
					process.exit(1);
				}
				if (char === '\u007f' || char === '\b') {
					value = value.slice(0, -1);
					continue;
				}
				value += char;
			}
		};
		stdin.on('data', onData);
	});
}

async function main() {
	const args = process.argv.slice(2);
	const jsonOnly = args.includes('--json');
	const positional = args.filter((arg) => arg !== '--json');

	if (positional.length < 1 || positional.length > 2) {
		printUsage();
		process.exit(1);
	}

	const [rawUsername, rawPassword] = positional;
	const username = String(rawUsername ?? '').trim();
	let password = String(rawPassword ?? '');
	if (!password) {
		const envPassword = String(process.env.KOPERASI_ADMIN_PASSWORD ?? '');
		if (envPassword) {
			password = envPassword;
		} else if (process.stdin.isTTY) {
			password = await promptHidden('Password admin: ');
		} else {
			password = String(await readStdin()).split(/\r?\n/)[0] ?? '';
		}
	}

	if (!username) {
		console.error('Username wajib diisi.');
		process.exit(1);
	}
	if (username.length > 60) {
		console.error('Username maksimal 60 karakter.');
		process.exit(1);
	}
	if (!password) {
		console.error('Password wajib diisi (argumen, stdin, atau env KOPERASI_ADMIN_PASSWORD).');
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
