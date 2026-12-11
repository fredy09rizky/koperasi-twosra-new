import { describe, expect, it } from 'vitest';
import { completeSeries, resolveStatsRange } from '../src/services/stats';

const NOW = new Date('2026-12-12T02:17:34.000Z');

describe('stats range', () => {
	it('default ke bulan berjalan WIB dan label "Bulan ini"', () => {
		const range = resolveStatsRange(undefined, undefined, NOW);
		expect(range).toEqual({ from: '2026-12-01', to: '2026-12-31', label: 'Bulan ini' });
	});

	it('memakai rentang eksplisit dan menolak urutan terbalik', () => {
		const range = resolveStatsRange('2026-11-01', '2026-11-30', NOW);
		expect(range?.from).toBe('2026-11-01');
		expect(range?.to).toBe('2026-11-30');
		expect(resolveStatsRange('2026-11-30', '2026-11-01', NOW)).toBeNull();
		expect(resolveStatsRange('2026-11-01', undefined, NOW)).toBeNull();
		expect(resolveStatsRange('2026-13-01', '2026-12-01', NOW)).toBeNull();
	});
});

describe('completeSeries', () => {
	it('melengkapi tanggal kosong dengan nilai nol', () => {
		const series = completeSeries(
			[{ date: '2026-12-02', revenue: 25000, orders: 1 }],
			'2026-12-01',
			'2026-12-03'
		);
		expect(series).toEqual([
			{ date: '2026-12-01', revenue: 0, orders: 0 },
			{ date: '2026-12-02', revenue: 25000, orders: 1 },
			{ date: '2026-12-03', revenue: 0, orders: 0 }
		]);
	});

	it('mengembalikan data apa adanya untuk rentang tidak masuk akal', () => {
		const source = [{ date: '2026-12-02', revenue: 1, orders: 1 }];
		expect(completeSeries(source, '2026-12-05', '2026-12-01')).toEqual(source);
	});
});
