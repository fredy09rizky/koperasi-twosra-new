import { addDaysIsoDate, todayWib } from '@koperasi/shared';

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Format timestamp SQLite `YYYY-MM-DD HH:MM:SS` (UTC) dari objek Date. */
export function toSqlTimestamp(date: Date): string {
	return date.toISOString().slice(0, 19).replace('T', ' ');
}

export function nowSql(now: Date = new Date()): string {
	return toSqlTimestamp(now);
}

/** Ubah timestamp SQL (UTC) menjadi ISO-8601 lengkap untuk respons API. */
export function sqlToIso(value: string | null | undefined): string | null {
	if (!value) return null;
	const trimmed = String(value).trim();
	if (!trimmed) return null;
	const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
	const withZone = /(?:z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : `${normalized}Z`;
	const date = new Date(withZone);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function addMinutes(date: Date, minutes: number): Date {
	return new Date(date.getTime() + minutes * 60_000);
}

export function addMinutesSql(base: Date, minutes: number): string {
	return toSqlTimestamp(addMinutes(base, minutes));
}

export function addHoursSql(base: Date, hours: number): string {
	return toSqlTimestamp(new Date(base.getTime() + hours * 3_600_000));
}

/** Awal hari WIB (YYYY-MM-DD) dikonversi ke timestamp SQL UTC. */
export function wibDayStartSql(isoDate: string): string {
	const date = new Date(`${isoDate}T00:00:00+07:00`);
	if (Number.isNaN(date.getTime())) throw new Error(`Tanggal tidak valid: ${isoDate}`);
	return toSqlTimestamp(date);
}

/**
 * Rentang [from, to] tanggal WIB menjadi batas SQL UTC,
 * `start` inklusif dan `end` eksklusif.
 */
export function wibRangeSql(fromIso: string, toIso: string): { start: string; end: string } {
	return {
		start: wibDayStartSql(fromIso),
		end: wibDayStartSql(addDaysIsoDate(toIso, 1))
	};
}

/** Teks tanggal+jam WIB dari timestamp SQL, dipakai untuk CSV. */
export function wibDateTimeText(value: string | null | undefined): string {
	const iso = sqlToIso(value);
	if (!iso) return '';
	const shifted = new Date(new Date(iso).getTime() + WIB_OFFSET_MS);
	return shifted.toISOString().slice(0, 16).replace('T', ' ');
}

/** Awal & akhir bulan berjalan dalam kalender WIB. */
export function currentWibMonth(now: Date = new Date()): { from: string; to: string } {
	const today = todayWib(now);
	const [yearText = '1970', monthText = '01'] = today.split('-');
	const year = Number(yearText);
	const month = Number(monthText);
	const firstDay = `${yearText}-${monthText}-01`;
	const lastDay = addDaysIsoDate(`${yearText}-${monthText}-01`, daysInMonth(year, month) - 1);
	return { from: firstDay, to: lastDay };
}

function daysInMonth(year: number, month: number): number {
	return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
