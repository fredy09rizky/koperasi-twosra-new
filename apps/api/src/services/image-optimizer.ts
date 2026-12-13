import { DEFAULT_IMAGE_ALLOWED_DOMAINS, IMAGE_OPTIMIZE_MAX_SOURCE_BYTES } from '../lib/constants';
import type { Bindings } from '../types';
import type { ApiStatus } from '../lib/http';
import { detectImageType } from '../lib/magic-bytes';

const MIN_SIZE = 64;
const MAX_SIZE = 2000;
const DEFAULT_WIDTH = 720;
const DEFAULT_HEIGHT = 480;
const STD_QUALITY = 72;
const MIN_QUALITY = 35;
const MAX_QUALITY = 90;
const FETCH_TIMEOUT_MS = 8_000;
const ALLOWED_FITS = new Set(['cover', 'contain', 'scale-down']);
/** Hanya gambar raster yang boleh dipantulkan dari origin sendiri (bukan SVG). */
const OPTIMIZED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export type OptimizeOutcome =
	{ ok: true; response: Response } | { ok: false; status: ApiStatus; message: string };

/** Domain allowlist dari env, dengan fallback aman. */
export function resolveImageAllowedDomains(env: Bindings): string[] {
	const raw = String(env.IMAGE_ALLOWED_DOMAINS ?? '').trim();
	if (!raw) return [...DEFAULT_IMAGE_ALLOWED_DOMAINS];
	return raw
		.split(',')
		.map((value) => value.trim().toLowerCase())
		.filter(Boolean);
}

function normalizeHostname(hostname: string): string {
	return hostname.trim().toLowerCase().replace(/^\[/g, '').replace(/\]$/g, '');
}

function isPrivateIpv4(host: string): boolean {
	const parts = host.split('.').map(Number);
	if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
		return false;
	}
	const [a = 0, b = 0] = parts;
	if (a === 0 || a === 10 || a === 127) return true;
	if (a === 169 && b === 254) return true;
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 192 && b === 168) return true;
	if (a === 100 && b >= 64 && b <= 127) return true;
	return false;
}

/** Blokir localhost, IP privat/literal, dan domain internal (mitigasi SSRF). */
export function isBlockedHostname(hostname: string): boolean {
	const host = normalizeHostname(hostname);
	if (!host) return true;
	if (host === 'localhost' || host.endsWith('.localhost')) return true;
	if (host.endsWith('.local') || host.endsWith('.internal')) return true;
	if (host.includes(':')) return true; // literal IPv6 diblokir seluruhnya
	return isPrivateIpv4(host);
}

export function isHostnameAllowed(hostname: string, allowedDomains: readonly string[]): boolean {
	const host = normalizeHostname(hostname);
	return allowedDomains.some(
		(domain) => domain.length > 0 && (host === domain || host.endsWith(`.${domain}`))
	);
}

/** Validasi URL sumber: protokol http(s), host tidak diblokir, bukan route optimizer itu sendiri. */
export function resolveImageSource(rawUrl: string, requestUrl: string): URL | null {
	const value = String(rawUrl ?? '').trim();
	if (!value) return null;
	let source: URL;
	let current: URL;
	try {
		source = new URL(value, requestUrl);
		current = new URL(requestUrl);
	} catch {
		return null;
	}
	if (source.protocol !== 'https:' && source.protocol !== 'http:') return null;
	if (isBlockedHostname(source.hostname)) return null;
	if (source.origin === current.origin && source.pathname.startsWith('/api/image-optimize')) return null;
	return source;
}

function clampInteger(raw: string | undefined, min: number, max: number, fallback: number): number {
	const parsed = Number(raw);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

async function readBodyCapped(response: Response, maxBytes: number): Promise<Uint8Array | null> {
	const declaredLength = Number(response.headers.get('content-length') ?? 0);
	if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return null;
	if (!response.body) return null;

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				return null;
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}

	const output = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		output.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return output;
}

export type OptimizeParams = {
	env: Bindings;
	requestUrl: string;
	rawUrl: string;
	width?: string;
	height?: string;
	quality?: string;
	fit?: string;
};

/** Ambil gambar eksternal dengan allowlist domain, redirect manual, dan batas ukuran. */
export async function optimizeImage(params: OptimizeParams): Promise<OptimizeOutcome> {
	const source = resolveImageSource(params.rawUrl, params.requestUrl);
	if (!source) return { ok: false, status: 400, message: 'URL gambar tidak valid.' };

	const allowedDomains = resolveImageAllowedDomains(params.env);
	if (!isHostnameAllowed(source.hostname, allowedDomains)) {
		return { ok: false, status: 403, message: 'Domain sumber gambar tidak diizinkan.' };
	}

	const width = clampInteger(params.width, MIN_SIZE, MAX_SIZE, DEFAULT_WIDTH);
	const height = clampInteger(params.height, MIN_SIZE, MAX_SIZE, DEFAULT_HEIGHT);
	const quality = clampInteger(params.quality, MIN_QUALITY, MAX_QUALITY, STD_QUALITY);
	const requestedFit = String(params.fit ?? '')
		.trim()
		.toLowerCase();
	const fit = ALLOWED_FITS.has(requestedFit) ? requestedFit : 'cover';

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
	let response: Response;
	try {
		const init = {
			redirect: 'manual',
			signal: controller.signal,
			cf: {
				image: { width, height, fit, quality, format: 'auto', metadata: 'none' },
				cacheEverything: true,
				cacheTtl: 86_400
			}
		} as unknown as RequestInit;
		response = await fetch(source.toString(), init);
	} catch {
		try {
			response = await fetch(source.toString(), { redirect: 'manual', signal: controller.signal });
		} catch {
			return { ok: false, status: 502, message: 'Gagal mengambil gambar sumber.' };
		}
	} finally {
		clearTimeout(timer);
	}

	if (response.status >= 300 && response.status < 400) {
		return { ok: false, status: 400, message: 'Redirect tidak diizinkan untuk optimasi gambar.' };
	}
	if (!response.ok) return { ok: false, status: 502, message: 'Gagal mengambil gambar sumber.' };

	const contentType = String(response.headers.get('content-type') ?? '').toLowerCase();
	if (!contentType.startsWith('image/')) {
		return { ok: false, status: 415, message: 'Sumber URL bukan file gambar.' };
	}
	if (!OPTIMIZED_MIME_TYPES.has(contentType.split(';')[0]?.trim() ?? '')) {
		return { ok: false, status: 415, message: 'Sumber gambar harus JPG, PNG, atau WebP.' };
	}

	const body = await readBodyCapped(response, IMAGE_OPTIMIZE_MAX_SOURCE_BYTES);
	if (!body) return { ok: false, status: 413, message: 'Ukuran gambar sumber melebihi batas aman.' };

	// Header Content-Type dari server sumber tidak dipercaya sendirian: isi objek wajib
	// benar-benar JPG/PNG/WebP (magic bytes), sama seperti validasi unggahan bukti bayar.
	const detected = detectImageType(body);
	if (!detected) {
		return { ok: false, status: 415, message: 'Isi gambar sumber bukan JPG, PNG, atau WebP.' };
	}

	const headers = new Headers();
	headers.set('Content-Type', detected.mime);
	headers.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
	headers.set('X-Image-Optimized', '1');
	headers.set('Vary', 'Accept');
	headers.set('Content-Length', String(body.byteLength));
	return { ok: true, response: new Response(body, { status: 200, headers }) };
}
