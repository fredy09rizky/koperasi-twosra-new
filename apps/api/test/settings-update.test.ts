import { describe, expect, it } from 'vitest';
import { settingsUpdateSchema, type SettingsUpdateInput } from '@koperasi/shared';
import { updateSettings } from '../src/db/settings';
import { saveSettings } from '../src/services/settings';
import { buildSyntheticStaticQris, createFakeD1, makeSettingsRow } from './test-fixtures';

const STATIC_QRIS = buildSyntheticStaticQris();
const NOOP_NOTIFY = (): void => undefined;

describe('settingsUpdateSchema — QRIS opsional', () => {
	it('menerima { store_open: false } tanpa qris_payload', () => {
		const parsed = settingsUpdateSchema.safeParse({ store_open: false });
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.store_open).toBe(false);
			expect(parsed.data.qris_payload).toBeUndefined();
			expect(parsed.data.store_note).toBeUndefined();
			expect(parsed.data.qris_merchant_name).toBeUndefined();
			expect(parsed.data.admin_wa_number).toBeUndefined();
		}
	});

	it('store_open tetap wajib', () => {
		expect(settingsUpdateSchema.safeParse({}).success).toBe(false);
		expect(settingsUpdateSchema.safeParse({ qris_payload: STATIC_QRIS }).success).toBe(false);
	});

	it('qris_payload bila dikirim tetap divalidasi formatnya', () => {
		expect(settingsUpdateSchema.safeParse({ store_open: true, qris_payload: 'bukan-qris' }).success).toBe(
			false
		);
		const parsed = settingsUpdateSchema.safeParse({ store_open: true, qris_payload: STATIC_QRIS });
		expect(parsed.success).toBe(true);
		if (parsed.success) expect(parsed.data.qris_payload).toBe(STATIC_QRIS);
	});

	it('field opsional eksplisit null tetap bisa menghapus nilai', () => {
		const parsed = settingsUpdateSchema.safeParse({
			store_open: true,
			store_note: null,
			qris_merchant_name: null,
			admin_wa_number: null
		});
		expect(parsed.success).toBe(true);
		if (parsed.success) {
			expect(parsed.data.store_note).toBeNull();
			expect(parsed.data.qris_merchant_name).toBeNull();
			expect(parsed.data.admin_wa_number).toBeNull();
		}
	});

	it('jam operasional opsional: HH:MM valid, selain itu ditolak', () => {
		const valid = settingsUpdateSchema.safeParse({
			store_open: true,
			open_time: '07:00',
			close_time: '15:30'
		});
		expect(valid.success).toBe(true);
		if (valid.success) {
			expect(valid.data.open_time).toBe('07:00');
			expect(valid.data.close_time).toBe('15:30');
		}
		expect(settingsUpdateSchema.safeParse({ store_open: true, open_time: '7:00' }).success).toBe(false);
		expect(settingsUpdateSchema.safeParse({ store_open: true, close_time: '24:00' }).success).toBe(false);
		// null eksplisit = kosongkan (UI menyembunyikan baris jam operasional).
		const cleared = settingsUpdateSchema.safeParse({ store_open: true, open_time: null });
		expect(cleared.success).toBe(true);
	});
});

describe('updateSettings hanya menulis kolom yang dikirim', () => {
	it('patch { store_open } tidak menyinggung qris_payload/merchant/WA/catatan', async () => {
		const { db, captured } = createFakeD1();
		await updateSettings(db, { store_open: false }, 'admin', '2026-12-12 00:00:00');
		const sql = captured[0]?.sql ?? '';
		expect(sql).toContain('UPDATE app_settings SET store_open = ?');
		expect(sql).not.toContain('qris_payload');
		expect(sql).not.toContain('qris_merchant_name');
		expect(sql).not.toContain('admin_wa_number');
		expect(sql).not.toContain('store_note');
		expect(captured[0]?.params.slice(0, 1)).toEqual([0]);
	});

	it('patch lengkap menulis semua kolom yang dikirim beserta null eksplisit', async () => {
		const { db, captured } = createFakeD1();
		await updateSettings(
			db,
			{
				store_open: true,
				store_note: null,
				qris_payload: STATIC_QRIS,
				qris_merchant_name: 'KOPERASI TWOSRA',
				admin_wa_number: '081234567890'
			},
			'admin',
			'2026-12-12 00:00:00'
		);
		const sql = captured[0]?.sql ?? '';
		for (const column of [
			'store_open',
			'store_note',
			'qris_payload',
			'qris_merchant_name',
			'admin_wa_number'
		]) {
			expect(sql).toContain(`${column} = ?`);
		}
	});

	it('patch jam operasional menulis kolom open_time/close_time', async () => {
		const { db, captured } = createFakeD1();
		await updateSettings(
			db,
			{ store_open: true, open_time: '08:00', close_time: '16:00' },
			'admin',
			'2026-12-13 00:00:00'
		);
		const sql = captured[0]?.sql ?? '';
		expect(sql).toContain('open_time = ?');
		expect(sql).toContain('close_time = ?');
		expect(captured[0]?.params).toContain('08:00');
		expect(captured[0]?.params).toContain('16:00');
	});
});

describe('saveSettings — tutup toko tanpa QRIS', () => {
	it('berhasil menyimpan status toko tanpa menyentuh qris_payload lama', async () => {
		const existing = makeSettingsRow({ store_open: 1, qris_payload: STATIC_QRIS });
		const { db, captured } = createFakeD1({ settings: existing });
		const input = settingsUpdateSchema.parse({ store_open: false }) as SettingsUpdateInput;

		const result = await saveSettings({
			db,
			input,
			actor: 'admin',
			ip: '1.2.3.4',
			notify: NOOP_NOTIFY
		});

		expect(result.ok).toBe(true);
		const update = captured.find((entry) => entry.sql.includes('UPDATE app_settings'));
		expect(update?.sql ?? '').not.toContain('qris_payload');
		expect(update?.params[0]).toBe(0);
		if (result.ok) {
			// Fake DB tidak memutasi baris; DTO dibangun dari baris lama, artinya
			// QRIS lama tetap ada dan tidak di-null-kan oleh patch status toko.
			expect(result.data.qris_payload).toBe(STATIC_QRIS);
		}
	});

	it('QRIS tidak valid hanya ditolak bila field-nya dikirim', async () => {
		const { db, captured } = createFakeD1({ settings: makeSettingsRow() });
		const result = await saveSettings({
			db,
			input: { store_open: true, qris_payload: '000201' } as SettingsUpdateInput,
			actor: 'admin',
			ip: '1.2.3.4',
			notify: NOOP_NOTIFY
		});
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.status).toBe(422);
			expect(result.code).toBe('QRIS_INVALID');
		}
		expect(captured.some((entry) => entry.sql.includes('UPDATE app_settings'))).toBe(false);
	});
});
