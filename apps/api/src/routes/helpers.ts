import type { Context } from 'hono';
import type { AppEnv } from '../types';
import { fail } from '../lib/http';
import type { ServiceFailure } from '../services/result';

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
