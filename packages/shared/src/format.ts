/**
 * Helper format bersama (backend & frontend).
 * Semua tanggal ditampilkan dalam zona waktu Asia/Jakarta (WIB, UTC+7).
 */

export const WIB_TIME_ZONE = 'Asia/Jakarta';
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Format angka rupiah tanpa desimal: 25000 -> "Rp25.000" */
export function formatRupiah(amount: number): string {
	const safe = Number.isFinite(amount) ? Math.trunc(amount) : 0;
	const sign = safe < 0 ? '-' : '';
	return `${sign}Rp${Math.abs(safe).toLocaleString('id-ID')}`;
}

/**
 * Rupiah ringkas untuk sumbu grafik: 1250000 -> "Rp1,3 jt".
 * Tetap satu sumber format uang; jangan membuat `Intl` sendiri di komponen.
 */
export function formatRupiahCompact(amount: number): string {
	const safe = Number.isFinite(amount) ? amount : 0;
	const compact = new Intl.NumberFormat('id-ID', {
		notation: 'compact',
		maximumFractionDigits: 1
	}).format(safe);
	return `Rp${compact}`;
}

/** Format tanggal ISO/UTC menjadi "12 Des 2026" (WIB). */
export function formatWibDate(input: string | null | undefined): string {
	const date = toDate(input);
	if (!date) return '-';
	return new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIME_ZONE,
		day: '2-digit',
		month: 'short',
		year: 'numeric'
	}).format(date);
}

/** Format tanggal + jam WIB: "12 Des 2026, 09.41" */
export function formatWibDateTime(input: string | null | undefined): string {
	const date = toDate(input);
	if (!date) return '-';
	return new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIME_ZONE,
		day: '2-digit',
		month: 'short',
		year: 'numeric',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	})
		.format(date)
		.replace('pukul', ',');
}

/** Format jam saja dalam WIB: "09.41" */
export function formatWibTime(input: string | null | undefined): string {
	const date = toDate(input);
	if (!date) return '-';
	return new Intl.DateTimeFormat('id-ID', {
		timeZone: WIB_TIME_ZONE,
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	}).format(date);
}

/**
 * Tanggal hari ini di WIB dalam format YYYY-MM-DD.
 * Dipakai untuk memvalidasi jadwal pengambilan tanpa bergantung TZ server.
 */
export function todayWib(now: Date = new Date()): string {
	const shifted = new Date(now.getTime() + WIB_OFFSET_MS);
	return shifted.toISOString().slice(0, 10);
}

/** Tambah sejumlah hari ke string tanggal YYYY-MM-DD. */
export function addDaysIsoDate(isoDate: string, days: number): string {
	const [y, m, d] = isoDate.split('-').map(Number);
	const base = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
	return new Date(base + days * 86_400_000).toISOString().slice(0, 10);
}

/** Selisih hari antara dua tanggal YYYY-MM-DD (b - a). */
export function diffIsoDays(a: string, b: string): number {
	const toUtc = (value: string) => {
		const [y, m, d] = value.split('-').map(Number);
		return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
	};
	return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** Apakah string tanggal berformat YYYY-MM-DD dan valid di kalender? */
export function isValidIsoDate(value: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [y, m, d] = value.split('-').map(Number);
	if (!y || !m || !d) return false;
	const date = new Date(Date.UTC(y, m - 1, d));
	return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Normalisasi nomor WhatsApp Indonesia ke format 08xxxxxxxxxx.
 * Menerima: 0812..., +62812..., 62812..., 0812-3456-7890, spasi.
 */
export function normalizeWaNumber(raw: string): string {
	let value = String(raw ?? '').replace(/[\s.()-]/g, '');
	if (value.startsWith('+')) value = value.slice(1);
	if (value.startsWith('620')) value = `62${value.slice(3)}`;
	if (value.startsWith('62')) value = `0${value.slice(2)}`;
	return value;
}

/** Nomor WA Indonesia yang valid setelah normalisasi. */
export function isValidWaNumber(raw: string): boolean {
	return /^08\d{7,12}$/.test(normalizeWaNumber(raw));
}

/** Tampilkan nomor WA dengan pemisah: 0812-3456-7890 */
export function formatWaNumber(raw: string): string {
	const value = normalizeWaNumber(raw);
	if (!isValidWaNumber(value)) return String(raw ?? '');
	const groups = value.match(/.{1,4}/g) ?? [];
	return groups.join('-');
}

/** Sembunyikan sebagian nomor WA untuk halaman publik: 0812****7890 */
export function maskWaNumber(raw: string): string {
	const value = normalizeWaNumber(raw);
	if (value.length <= 8) return value;
	return `${value.slice(0, 4)}****${value.slice(-4)}`;
}

/** Sembunyikan sebagian nama: "Ahmad Fauzi" -> "Ahmad F." */
export function maskName(name: string): string {
	const parts = String(name ?? '')
		.trim()
		.split(/\s+/)
		.filter(Boolean);
	if (parts.length <= 1) return parts[0] ?? '-';
	return `${parts[0]} ${parts
		.slice(1)
		.map((part) => `${part.charAt(0)}.`)
		.join(' ')}`;
}

/** Jam 24 jam `HH:MM` menjadi gaya Indonesia: "07:00" -> "07.00". */
export function formatClockTime(value: string | null | undefined): string | null {
	const [hour = '', minute = ''] = String(value ?? '')
		.trim()
		.split(':');
	if (!hour || !minute) return null;
	return `${hour}.${minute}`;
}

/**
 * Rentang jam operasional untuk teks tampilan: "07.00–15.30 WIB".
 * `null` bila salah satu jam belum diatur, agar UI bisa menyembunyikan barisnya.
 */
export function formatOperatingHours(
	open: string | null | undefined,
	close: string | null | undefined
): string | null {
	const start = formatClockTime(open);
	const end = formatClockTime(close);
	if (!start || !end) return null;
	return `${start}–${end} WIB`;
}

/** Ubah string apa pun menjadi ID pesanan yang aman. */
export function sanitizeOrderId(value: string): string {
	return String(value ?? '')
		.toUpperCase()
		.replace(/[^A-Z0-9-]/g, '')
		.slice(0, 40);
}

/**
 * Bentuk token pesanan (`lookup_token` / `verification_token`) yang masuk akal.
 * Token dibuat dari `randomToken()` base64url (24 byte → 32 karakter, 18 byte → 24
 * karakter). Dipakai untuk menolak token sampah **sebelum** menyentuh DB dan sebelum
 * baris rate limit baru ditulis, tanpa mengubah kunci/limit rate limit.
 */
export function isPlausibleOrderToken(value: string | null | undefined): boolean {
	return /^[A-Za-z0-9_-]{20,64}$/.test(String(value ?? '').trim());
}

function toDate(input: string | null | undefined): Date | null {
	if (!input) return null;
	const normalized = input.includes('T') ? input : input.replace(' ', 'T');
	const withZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(normalized) ? normalized : `${normalized}Z`;
	const date = new Date(withZone);
	return Number.isNaN(date.getTime()) ? null : date;
}
