/**
 * Kriptografi untuk autentikasi & bukti bayar.
 *
 * Catatan Cloudflare Workers: PBKDF2 dibatasi maksimal 100.000 iterasi,
 * jadi nilai itu dipakai sebagai batas atas sekaligus format standar.
 */

export const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_SALT_BYTES = 16;
const PBKDF2_HASH_BYTES = 32;
const PBKDF2_PREFIX = 'pbkdf2$sha256';

const encoder = new TextEncoder();

export function bytesToBase64Url(bytes: Uint8Array): string {
	let binary = '';
	const chunkSize = 0x8000;
	for (let index = 0; index < bytes.length; index += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(text: string): Uint8Array {
	const normalized = text.replace(/-/g, '+').replace(/_/g, '/');
	const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}
	return bytes;
}

/** Token acak URL-safe (dipakai untuk lookup/verification/session/admin). */
export function randomToken(byteLength = 32): string {
	if (byteLength <= 0) throw new Error('Panjang token harus positif');
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return bytesToBase64Url(bytes);
}

export function randomHex(byteLength = 16): string {
	const bytes = new Uint8Array(byteLength);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Bilangan bulat acak inklusif [min, max] tanpa bias modulo. */
export function randomInt(min: number, max: number): number {
	if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
		throw new Error('Rentang bilangan acak tidak valid');
	}
	const range = max - min + 1;
	const maxUint32 = 0xffffffff;
	const limit = maxUint32 - (maxUint32 % range);
	const buffer = new Uint32Array(1);
	let value: number;
	do {
		crypto.getRandomValues(buffer);
		value = buffer[0] ?? 0;
	} while (value >= limit);
	return min + (value % range);
}

const ALPHANUMERIC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function randomAlphanumeric(length: number, alphabet = ALPHANUMERIC): string {
	let output = '';
	for (let index = 0; index < length; index += 1) {
		output += alphabet.charAt(randomInt(0, alphabet.length - 1));
	}
	return output;
}

/** SHA-256 heksadesimal huruf kecil. */
export async function sha256Hex(data: string | ArrayBuffer | Uint8Array): Promise<string> {
	const bytes = typeof data === 'string' ? encoder.encode(data) : data;
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Perbandingan constant-time sederhana untuk menghindari timing side-channel. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let index = 0; index < a.length; index += 1) {
		diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
	}
	return diff === 0;
}

async function derivePbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
	const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
		'deriveBits'
	]);
	const bits = await crypto.subtle.deriveBits(
		{ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
		keyMaterial,
		PBKDF2_HASH_BYTES * 8
	);
	return new Uint8Array(bits);
}

/** Hash password format `pbkdf2$sha256$100000$<saltB64url>$<hashB64url>`. */
export async function hashPassword(password: string): Promise<string> {
	if (typeof password !== 'string' || password.length === 0) {
		throw new Error('Password tidak boleh kosong');
	}
	const salt = new Uint8Array(PBKDF2_SALT_BYTES);
	crypto.getRandomValues(salt);
	const hash = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
	return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${bytesToBase64Url(salt)}$${bytesToBase64Url(hash)}`;
}

/** Verifikasi password terhadap hash tersimpan. Tidak pernah melempar untuk input salah. */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
	if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
	const parts = storedHash.trim().split('$');
	if (parts.length !== 5) return false;
	const [algorithm, digest, iterationsText, saltText, hashText] = parts;
	if (algorithm !== 'pbkdf2' || digest !== 'sha256') return false;

	const iterations = Number(iterationsText);
	if (!Number.isInteger(iterations) || iterations <= 0 || iterations > PBKDF2_ITERATIONS) return false;

	try {
		const salt = base64UrlToBytes(saltText ?? '');
		const expected = base64UrlToBytes(hashText ?? '');
		if (salt.length === 0 || expected.length === 0) return false;
		const actual = await derivePbkdf2(password, salt, iterations);
		return timingSafeEqual(actual, expected);
	} catch {
		return false;
	}
}

/** Masking rahasia untuk log/notifikasi: hanya 4 karakter awal & akhir. */
export function maskSecret(value: string): string {
	const text = String(value ?? '');
	if (text.length === 0) return '-';
	if (text.length <= 8) return '***';
	return `${text.slice(0, 4)}...${text.slice(-4)}`;
}

/** Bandingkan dua string rahasia tanpa membocorkan waktu eksekusi. */
export function timingSafeEqualText(a: string, b: string): boolean {
	const encoder = new TextEncoder();
	const left = encoder.encode(String(a ?? ''));
	const right = encoder.encode(String(b ?? ''));
	// Panjang berbeda tetap dibandingkan dengan buffer berukuran sama agar tidak
	// langsung berhenti pada perbedaan panjang.
	const length = Math.max(left.length, right.length);
	const paddedLeft = new Uint8Array(length);
	const paddedRight = new Uint8Array(length);
	paddedLeft.set(left);
	paddedRight.set(right);
	const equal = timingSafeEqual(paddedLeft, paddedRight);
	return equal && left.length === right.length;
}
