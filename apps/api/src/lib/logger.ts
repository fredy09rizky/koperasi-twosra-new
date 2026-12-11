import type { Bindings } from '../types';
import { environmentOf } from './env';

export type LogMeta = Record<string, unknown>;

export interface Logger {
	info(message: string, meta?: LogMeta): void;
	warn(message: string, meta?: LogMeta): void;
	error(message: string, meta?: LogMeta): void;
}

/** Ubah error apa pun menjadi pesan singkat yang aman dicatat. */
export function errorMessage(error: unknown): string {
	if (error instanceof Error) return error.message;
	if (typeof error === 'string') return error;
	return 'unknown-error';
}

function buildEntry(
	level: string,
	environment: string,
	message: string,
	base: LogMeta,
	meta?: LogMeta
): string {
	const entry: LogMeta = {
		level,
		time: new Date().toISOString(),
		service: 'koperasi-api',
		environment,
		message,
		...base,
		...(meta ?? {})
	};
	try {
		return JSON.stringify(entry);
	} catch {
		return JSON.stringify({ level, time: entry.time, service: 'koperasi-api', message });
	}
}

/**
 * Structured logger: satu baris JSON per event.
 * Dipakai untuk seluruh logika bisnis; `console` hanya boleh muncul di file ini.
 */
export function createLogger(env: Pick<Bindings, 'ENVIRONMENT'>, base: LogMeta = {}): Logger {
	const environment = environmentOf(env);
	return {
		info(message, meta) {
			console.log(buildEntry('info', environment, message, base, meta));
		},
		warn(message, meta) {
			console.warn(buildEntry('warn', environment, message, base, meta));
		},
		error(message, meta) {
			console.error(buildEntry('error', environment, message, base, meta));
		}
	};
}
