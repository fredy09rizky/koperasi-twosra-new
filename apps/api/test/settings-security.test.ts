import { describe, expect, it } from 'vitest';
import { calculateCrc16, convertToDynamic } from '@koperasi/qris';
import type { Bindings } from '../src/types';
import { collectEnvProblems, validateEnv } from '../src/lib/env';
import { sanitizeRequestPath } from '../src/middleware/request-logger';
import { validateQrisPayload } from '../src/services/settings';

function tlv(tag: string, value: string): string {
	return `${tag}${String(value.length).padStart(2, '0')}${value}`;
}

function withCrc(body: string): string {
	const input = `${body}6304`;
	return `${input}${calculateCrc16(input)}`;
}

const STATIC_QRIS = withCrc(
	tlv('00', '01') +
		tlv('01', '11') +
		tlv('26', tlv('00', 'ID.CO.EXAMPLE.WWW')) +
		tlv('52', '5812') +
		tlv('53', '360') +
		tlv('58', 'ID') +
		tlv('59', 'KOPERASI TWOSRA') +
		tlv('60', 'JAKARTA')
);

describe('environment validation', () => {
	const validEnv = {
		ENVIRONMENT: 'production',
		JWT_SECRET: 'a'.repeat(32)
	} as Bindings;

	it('menerima environment lengkap', () => {
		expect(collectEnvProblems(validEnv)).toEqual([]);
		expect(() => validateEnv(validEnv)).not.toThrow();
	});

	it('menolak JWT_SECRET pendek/hilang dan ENVIRONMENT kosong', () => {
		const problems = collectEnvProblems({ JWT_SECRET: 'pendek' } as Bindings);
		expect(problems.join(' ')).toMatch(/ENVIRONMENT/);
		expect(problems.join(' ')).toMatch(/JWT_SECRET minimal 32/);
		expect(() => validateEnv({} as Bindings)).toThrow(/Konfigurasi environment tidak valid/);
	});
});

describe('request log sanitization', () => {
	it('menyembunyikan token pesanan & verifikasi dari path log', () => {
		expect(sanitizeRequestPath('/api/orders/token-rahasia')).toBe('/api/orders/:lookupToken');
		expect(sanitizeRequestPath('/api/orders/token-rahasia/proof')).toBe('/api/orders/:lookupToken/proof');
		expect(sanitizeRequestPath('/api/verify/token-publik')).toBe('/api/verify/:verificationToken');
		expect(sanitizeRequestPath('/api/admin/orders')).toBe('/api/admin/orders');
	});
});

describe('validasi QRIS pengaturan', () => {
	it('menerima QRIS statis valid dan memberi pratinjau dinamis', () => {
		const result = validateQrisPayload(STATIC_QRIS);
		expect(result.valid).toBe(true);
		expect(result.method).toBe('static');
		expect(result.already_dynamic).toBe(false);
		expect(result.merchant_name).toBe('KOPERASI TWOSRA');
		expect(result.merchant_city).toBe('JAKARTA');
		expect(result.dynamic_preview).not.toBeNull();
		expect(result.preview_qr_svg).toContain('<svg');
	});

	it('menolak QRIS dinamis agar admin memakai string statis', () => {
		const dynamic = convertToDynamic(STATIC_QRIS, 25037);
		const result = validateQrisPayload(dynamic);
		expect(result.valid).toBe(true);
		expect(result.already_dynamic).toBe(true);
		expect(result.method).toBe('dynamic');
		expect(result.dynamic_preview).toBeNull();
	});

	it('melaporkan CRC rusak sebagai tidak valid', () => {
		const broken = `${STATIC_QRIS.slice(0, -4)}0000`;
		const result = validateQrisPayload(broken);
		expect(result.valid).toBe(false);
		expect(result.errors.length).toBeGreaterThan(0);
	});
});
