import type { ApiErrorCode, ApiStatus } from '../lib/http';

/** Kegagalan service yang siap dipetakan ke envelope API. */
export type ServiceFailure = {
	ok: false;
	status: ApiStatus;
	code: ApiErrorCode;
	message: string;
	fieldErrors?: Record<string, string>;
};

export type ServiceResult<T> = { ok: true; data: T } | ServiceFailure;

export function failure(
	status: ApiStatus,
	code: ApiErrorCode,
	message: string,
	fieldErrors?: Record<string, string>
): ServiceFailure {
	const result: ServiceFailure = { ok: false, status, code, message };
	if (fieldErrors) result.fieldErrors = fieldErrors;
	return result;
}
