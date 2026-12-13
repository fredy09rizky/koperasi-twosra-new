import { describe, expect, it } from 'vitest';
import {
	addDaysIsoDate,
	diffIsoDays,
	formatClockTime,
	formatOperatingHours,
	formatRupiah,
	formatWaNumber,
	formatWibDate,
	isValidIsoDate,
	isValidWaNumber,
	maskName,
	maskWaNumber,
	normalizeWaNumber,
	todayWib
} from '@koperasi/shared';

describe('format uang & tanggal bersama', () => {
	it('formatRupiah memberi pemisah ribuan tanpa desimal', () => {
		expect(formatRupiah(25000)).toBe('Rp25.000');
		expect(formatRupiah(0)).toBe('Rp0');
		expect(formatRupiah(-1500)).toBe('-Rp1.500');
		expect(formatRupiah(Number.NaN)).toBe('Rp0');
	});

	it('formatWibDate memakai kalender WIB, bukan UTC', () => {
		// 2026-12-11T17:00Z = 2026-12-12 00:00 WIB.
		expect(formatWibDate('2026-12-11T17:00:00.000Z')).toMatch(/Des 2026/);
		expect(formatWibDate(null)).toBe('-');
		expect(formatWibDate('bukan-tanggal')).toBe('-');
	});

	it('todayWib & aritmetika tanggal mengikuti offset +7 jam', () => {
		expect(todayWib(new Date('2026-12-11T16:59:00.000Z'))).toBe('2026-12-11');
		expect(todayWib(new Date('2026-12-11T17:00:00.000Z'))).toBe('2026-12-12');
		expect(addDaysIsoDate('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDaysIsoDate('2026-03-01', -1)).toBe('2026-02-28');
		expect(diffIsoDays('2026-12-01', '2026-12-31')).toBe(30);
		expect(diffIsoDays('2026-12-31', '2026-12-01')).toBe(-30);
	});

	it('isValidIsoDate menolak format & tanggal yang tidak ada', () => {
		expect(isValidIsoDate('2026-12-12')).toBe(true);
		expect(isValidIsoDate('2026-02-30')).toBe(false);
		expect(isValidIsoDate('12-12-2026')).toBe(false);
		expect(isValidIsoDate('2026-13-01')).toBe(false);
	});
});

describe('format nomor WhatsApp', () => {
	it('normalizeWaNumber menerima variasi umum', () => {
		expect(normalizeWaNumber('0812-3456-7890')).toBe('081234567890');
		expect(normalizeWaNumber('+62 812 3456 7890')).toBe('081234567890');
		expect(normalizeWaNumber('6281234567890')).toBe('081234567890');
		expect(normalizeWaNumber('(0812) 3456.7890')).toBe('081234567890');
	});

	it('isValidWaNumber & formatWaNumber', () => {
		expect(isValidWaNumber('081234567890')).toBe(true);
		expect(isValidWaNumber('+6281234567890')).toBe(true);
		expect(isValidWaNumber('0212345678')).toBe(false);
		expect(isValidWaNumber('0812')).toBe(false);
		expect(formatWaNumber('081234567890')).toBe('0812-3456-7890');
	});

	it('maskWaNumber & maskName menyembunyikan data pribadi', () => {
		expect(maskWaNumber('081234567890')).toBe('0812****7890');
		expect(maskWaNumber('0812')).toBe('0812');
		expect(maskName('Ahmad Fauzi')).toBe('Ahmad F.');
		expect(maskName('  ')).toBe('-');
	});
});

describe('format jam operasional', () => {
	it('formatClockTime mengubah HH:MM menjadi gaya Indonesia', () => {
		expect(formatClockTime('07:00')).toBe('07.00');
		expect(formatClockTime('15:30')).toBe('15.30');
		expect(formatClockTime('')).toBeNull();
		expect(formatClockTime(null)).toBeNull();
	});

	it('formatOperatingHours menyusun rentang atau null bila belum lengkap', () => {
		expect(formatOperatingHours('07:00', '15:30')).toBe('07.00–15.30 WIB');
		expect(formatOperatingHours('07:00', null)).toBeNull();
		expect(formatOperatingHours(null, '15:30')).toBeNull();
	});
});
