import { describe, expect, it } from 'vitest';
import app from '../src/index';
import type { AppVariables, Bindings } from '../src/types';
import { createFakeD1, makeOrderItemRow, makeOrderRow, makeSettingsRow } from './test-fixtures';

const EXECUTION_CTX = {} as ExecutionContext;

type RouteContext = { Bindings: Bindings; Variables: AppVariables };

function envWith(db: D1Database): RouteContext['Bindings'] {
	return { DB: db, ENVIRONMENT: 'test', JWT_SECRET: 'x'.repeat(40) } as Bindings;
}

async function getOrder(orderOverrides: Parameters<typeof makeOrderRow>[0]): Promise<{
	status: number;
	json: { success: boolean; data?: Record<string, unknown> };
	text: string;
}> {
	const order = makeOrderRow(orderOverrides);
	const { db } = createFakeD1({
		order,
		items: [makeOrderItemRow()],
		reviews: [],
		settings: makeSettingsRow()
	});
	const response = await app.fetch(
		new Request('https://koperasi.example.com/api/orders/lookup-token-rahasia'),
		envWith(db),
		EXECUTION_CTX
	);
	const text = await response.text();
	return {
		status: response.status,
		json: JSON.parse(text) as { success: boolean; data?: Record<string, unknown> },
		text
	};
}

describe('GET /api/orders/:lookupToken — instruksi pembayaran', () => {
	it('status MENUNGGU_PEMBAYARAN mengembalikan payment dengan qr_svg valid', async () => {
		const result = await getOrder({ status: 'MENUNGGU_PEMBAYARAN' });
		expect(result.status).toBe(200);
		const order = result.json.data;
		expect(order?.status).toBe('MENUNGGU_PEMBAYARAN');

		const payment = order?.payment as Record<string, unknown> | null;
		expect(payment).not.toBeNull();
		expect(String(payment?.qr_svg)).toMatch(/^<svg/);
		expect(String(payment?.qr_svg)).toContain('viewBox');
		expect(payment?.qris_string).toBe(makeOrderRow().qris_payload);
		expect(payment?.merchant_name).toBe('KOPERASI TWOSRA');
		expect(payment?.amount).toBe(25037);
		expect(payment?.unique_code).toBe(37);
		expect(payment?.expires_at).toBe('2026-12-12T04:17:34.000Z');
	});

	it('status DIBAYAR mengembalikan payment null dan tidak membocorkan qris_payload', async () => {
		const result = await getOrder({
			status: 'DIBAYAR',
			paid_at: '2026-12-12 03:00:00',
			qris_payload: makeOrderRow().qris_payload
		});
		expect(result.status).toBe(200);
		expect(result.json.data?.payment).toBeNull();
		expect(result.text).not.toContain(makeOrderRow().qris_payload);
	});

	it('status DITOLAK juga payment null', async () => {
		const result = await getOrder({ status: 'DITOLAK' });
		expect(result.json.data?.payment).toBeNull();
	});
});
