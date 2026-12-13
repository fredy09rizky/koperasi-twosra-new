import type { Context } from 'hono';
import type { AppEnv } from '../types';
import { fail, type ApiErrorCode } from '../lib/http';
import type { ServiceFailure } from '../services/result';

/** Margin untuk overhead multipart (boundary + header bagian). */
const MULTIPART_MARGIN_BYTES = 512 * 1024;

/**
 * Tolak body multipart yang jelas melebihi batas sebelum `formData()` diparse
 * (hemat memori isolate). `null` berarti boleh lanjut.
 */
export function rejectOversizedUpload(
	c: Context<AppEnv>,
	maxBytes: number,
	code: ApiErrorCode = 'VALIDATION_ERROR'
): Response | null {
	const declaredLength = Number(c.req.header('content-length') ?? 0);
	if (!Number.isFinite(declaredLength) || declaredLength <= maxBytes + MULTIPART_MARGIN_BYTES) {
		return null;
	}
	return fail(c, 413, code, `Ukuran file maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`, {
		image: `Maksimal ${Math.round(maxBytes / (1024 * 1024))} MB`
	});
}

/** Petakan kegagalan service ke envelope API. */
export function respondFailure(c: Context<AppEnv>, failure: ServiceFailure): Response {
	return fail(c, failure.status, failure.code, failure.message, failure.fieldErrors);
}

/** Baca form multipart; `null` bila body bukan form yang valid. */
export async function readFormData(c: Context<AppEnv>): Promise<FormData | null> {
	try {
		return await c.req.formData();
	} catch {
		return null;
	}
}

/** Ambil file dari FormData dengan narrowing aman (tanpa `any`). */
export function formValue(form: FormData, field: string): unknown {
	const value = form.get(field);
	return value ?? null;
}

export function parsePositiveInt(raw: string | undefined): number | null {
	const parsed = Number(raw);
	if (!Number.isInteger(parsed) || parsed <= 0) return null;
	return parsed;
}
