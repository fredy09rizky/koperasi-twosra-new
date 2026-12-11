/**
 * Akses localStorage yang aman (mode privat / kuota penuh tidak boleh merusak UI).
 */

export const storageKeys = {
	cart: 'koperasi_cart_v2',
	lastOrderToken: 'koperasi_last_order_token',
	lastPayment: 'koperasi_last_payment',
	soundMuted: 'koperasi_sound_muted',
	theme: 'koperasi_theme'
} as const;

export function readString(key: string): string | null {
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

export function writeString(key: string, value: string): void {
	try {
		window.localStorage.setItem(key, value);
	} catch {
		/* diamkan: UI tetap berjalan tanpa persistensi */
	}
}

export function removeKey(key: string): void {
	try {
		window.localStorage.removeItem(key);
	} catch {
		/* diamkan */
	}
}

export function readJson<T>(key: string, fallback: T): T {
	const raw = readString(key);
	if (!raw) return fallback;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return fallback;
	}
}

export function writeJson(key: string, value: unknown): void {
	try {
		writeString(key, JSON.stringify(value));
	} catch {
		/* diamkan */
	}
}
