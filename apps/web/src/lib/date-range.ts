/**
 * Rentang tanggal bantu untuk halaman admin & statistik.
 * Semua perhitungan memakai tanggal WIB dari `todayWib()` (shared), bukan zona perangkat.
 */
import { addDaysIsoDate, diffIsoDays, todayWib } from '@koperasi/shared';

export type DateRange = { from: string; to: string };

export function monthRange(today = todayWib()): DateRange {
	const [year, month] = today.split('-');
	const lastDay = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
	return { from: `${year}-${month}-01`, to: `${year}-${month}-${String(lastDay).padStart(2, '0')}` };
}

export function yearRange(today = todayWib()): DateRange {
	const year = today.slice(0, 4);
	return { from: `${year}-01-01`, to: `${year}-12-31` };
}

export function lastNDays(days: number, today = todayWib()): DateRange {
	return { from: addDaysIsoDate(today, -(days - 1)), to: today };
}

/** Label sumbu grafik: 2026-12-01 → "1/12". */
export function axisLabel(isoDate: string): string {
	const parts = isoDate.split('-');
	const day = Number(parts[2] ?? '1');
	const month = Number(parts[1] ?? '1');
	return `${day}/${month}`;
}

/** Jarak hari dari hari ini (untuk label "hari ini", "besok", dsb.). */
export function dayOffset(isoDate: string, today = todayWib()): number {
	return diffIsoDays(today, isoDate);
}
