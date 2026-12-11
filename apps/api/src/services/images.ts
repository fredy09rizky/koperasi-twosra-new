import { IMAGE_MIME_TYPES } from '@koperasi/shared';
import type { ApiErrorCode, ApiStatus } from '../lib/http';
import { detectImageType, matchesDeclaredMime } from '../lib/magic-bytes';
import { generateObjectSuffix } from '../lib/ids';

export type ValidatedImage = {
	ok: true;
	bytes: Uint8Array;
	mime: string;
	ext: string;
	size: number;
};

export type ImageValidationFailure = {
	ok: false;
	status: ApiStatus;
	code: ApiErrorCode;
	message: string;
	fieldErrors: Record<string, string>;
};

type FileLike = { type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> };

function isFileLike(value: unknown): value is FileLike {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as Record<string, unknown>;
	return (
		typeof candidate.type === 'string' &&
		typeof candidate.size === 'number' &&
		typeof candidate.arrayBuffer === 'function'
	);
}

function megabytes(bytes: number): string {
	return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/**
 * Validasi unggahan gambar: ukuran, MIME whitelist, dan kecocokan magic bytes.
 * Header `Content-Type` dari klien tidak pernah dipercaya sendirian.
 */
export async function validateImageUpload(
	value: unknown,
	options: { field: string; maxBytes: number; allowedMimes?: readonly string[]; code?: ApiErrorCode }
): Promise<ValidatedImage | ImageValidationFailure> {
	const code = options.code ?? 'PROOF_INVALID';
	const fail = (status: ApiStatus, message: string): ImageValidationFailure => ({
		ok: false,
		status,
		code,
		message,
		fieldErrors: { [options.field]: message }
	});

	if (!isFileLike(value)) {
		return fail(422, 'File gambar wajib diunggah.');
	}
	if (value.size <= 0) {
		return fail(422, 'File gambar kosong.');
	}
	if (value.size > options.maxBytes) {
		return fail(413, `Ukuran file maksimal ${megabytes(options.maxBytes)}.`);
	}

	const declaredMime = value.type.trim().toLowerCase();
	const allowed = options.allowedMimes ?? IMAGE_MIME_TYPES;
	if (!allowed.includes(declaredMime)) {
		return fail(422, 'Format file harus JPG, PNG, atau WEBP.');
	}

	let bytes: Uint8Array;
	try {
		bytes = new Uint8Array(await value.arrayBuffer());
	} catch {
		return fail(422, 'File gambar tidak dapat dibaca.');
	}
	if (bytes.byteLength > options.maxBytes) {
		return fail(413, `Ukuran file maksimal ${megabytes(options.maxBytes)}.`);
	}

	const detected = detectImageType(bytes);
	if (!detected) {
		return fail(422, 'Isi file bukan gambar JPG/PNG/WEBP yang valid.');
	}
	if (!matchesDeclaredMime(bytes, declaredMime)) {
		return fail(422, 'Tipe file tidak cocok dengan isi gambarnya.');
	}

	return { ok: true, bytes, mime: detected.mime, ext: detected.ext, size: bytes.byteLength };
}

export function buildProofObjectKey(orderId: string, ext: string, now: Date = new Date()): string {
	return `proofs/${orderId}/${now.getTime()}-${generateObjectSuffix()}.${ext}`;
}

export function buildProductObjectKey(ext: string): string {
	return `products/${crypto.randomUUID()}.${ext}`;
}

export function buildQrisObjectKey(ext: string): string {
	return `qris/${crypto.randomUUID()}.${ext}`;
}

/** URL publik untuk kunci R2 yang boleh disajikan; `null` untuk prefix privat. */
export function publicUrlForKey(key: string | null | undefined): string | null {
	if (!key) return null;
	if (key.startsWith('products/')) return `/api/files/products/${key.slice('products/'.length)}`;
	if (key.startsWith('qris/')) return `/api/files/qris/${key.slice('qris/'.length)}`;
	return null;
}

/** Validasi nama file pada route /api/files (satu segmen, tanpa path traversal). */
export function sanitizeFileKey(raw: string): string | null {
	const key = String(raw ?? '');
	if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(key)) return null;
	if (key.includes('..')) return null;
	return key;
}
