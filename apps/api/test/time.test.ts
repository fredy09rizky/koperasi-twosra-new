import { describe, expect, it } from 'vitest';
import {
	currentWibMonth,
	nowSql,
	sqlToIso,
	toSqlTimestamp,
	wibDateTimeText,
	wibDayStartSql,
	wibRangeSql
} from '../src/lib/time';

describe('time', () => {
	it('menyimpan timestamp dalam format SQLite UTC', () => {
		const text = toSqlTimestamp(new Date('2026-12-12T02:17:34.567Z'));
		expect(text).toBe('2026-12-12 02:17:34');
		expect(nowSql(new Date('2026-01-02T03:04:05Z'))).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
	});

	it('mengubah timestamp SQL menjadi ISO-8601 UTC', () => {
		expect(sqlToIso('2026-12-12 02:17:34')).toBe('2026-12-12T02:17:34.000Z');
		expect(sqlToIso(null)).toBeNull();
		expect(sqlToIso('')).toBeNull();
		expect(sqlToIso('bukan tanggal')).toBeNull();
	});

	it('awal hari WIB sama dengan 17:00 UTC hari sebelumnya', () => {
		expect(wibDayStartSql('2026-12-12')).toBe('2026-12-11 17:00:00');
	});

	it('rentang tanggal WIB memakai batas akhir eksklusif', () => {
		const range = wibRangeSql('2026-12-01', '2026-12-31');
		expect(range.start).toBe('2026-11-30 17:00:00');
		expect(range.end).toBe('2026-12-31 17:00:00');
	});

	it('menampilkan waktu WIB untuk CSV', () => {
		expect(wibDateTimeText('2026-12-12 02:17:34')).toBe('2026-12-12 09:17');
		expect(wibDateTimeText(null)).toBe('');
	});

	it('menghitung bulan berjalan dalam kalender WIB', () => {
		expect(currentWibMonth(new Date('2026-02-15T05:00:00Z'))).toEqual({
			from: '2026-02-01',
			to: '2026-02-28'
		});
		expect(currentWibMonth(new Date('2028-02-15T05:00:00Z')).to).toBe('2028-02-29');
	});
});
