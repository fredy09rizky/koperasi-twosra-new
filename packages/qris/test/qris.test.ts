import { describe, expect, it } from 'vitest';
import {
	calculateCrc16,
	convertToDynamic,
	parseQris,
	parseTlv,
	renderQrSvg,
	serializeTlv,
	makeTlv,
	validateQris
} from '../src/index';

/** Bungkus potongan TLV menjadi string QRIS lengkap dengan CRC tag 63. */
function withCrc(body: string): string {
	const crcInput = `${body}6304`;
	return `${crcInput}${calculateCrc16(crcInput)}`;
}

function tlv(tag: string, value: string): string {
	return `${tag}${String(value.length).padStart(2, '0')}${value}`;
}

/**
 * Payload QRIS statis sintetis tapi struktural valid (bukan milik merchant nyata):
 * lengkap dengan merchant account information, MCC, mata uang, negara, nama, dan kota.
 */
function buildStaticPayload(includeTag01 = true): string {
	const merchantAccount = tlv('00', 'ID.CO.EXAMPLE.WWW') + tlv('01', '936000000000000') + tlv('03', 'UMI');
	const body =
		tlv('00', '01') +
		(includeTag01 ? tlv('01', '11') : '') +
		tlv('26', merchantAccount) +
		tlv('52', '5812') +
		tlv('53', '360') +
		tlv('58', 'ID') +
		tlv('59', 'KOPERASI TWOSRA') +
		tlv('60', 'JAKARTA');
	return withCrc(body);
}

const STATIC_PAYLOAD = buildStaticPayload();

describe('calculateCrc16', () => {
	it('menghasilkan 29B1 untuk vektor uji "123456789" (CRC16-CCITT-FALSE)', () => {
		expect(calculateCrc16('123456789')).toBe('29B1');
	});

	it('selalu mengembalikan 4 karakter heksadesimal huruf besar', () => {
		expect(calculateCrc16('')).toBe('FFFF');
		expect(calculateCrc16('a')).toMatch(/^[0-9A-F]{4}$/);
	});
});

describe('parseTlv / parseQris', () => {
	it('mengurai TLV bersarang pada merchant account information', () => {
		const elements = parseTlv(STATIC_PAYLOAD);
		const merchant = elements.find((element) => element.tag === '26');
		expect(merchant?.children?.map((child) => child.tag)).toEqual(['00', '01', '03']);
	});

	it('mengekstrak nama merchant, kota, metode, dan CRC', () => {
		const parsed = parseQris(STATIC_PAYLOAD);
		expect(parsed.method).toBe('static');
		expect(parsed.merchantName).toBe('KOPERASI TWOSRA');
		expect(parsed.merchantCity).toBe('JAKARTA');
		expect(parsed.currency).toBe('360');
		expect(parsed.crc).toBe(STATIC_PAYLOAD.slice(-4));
	});

	it('menolak TLV yang terpotong dengan error jelas', () => {
		expect(() => parseTlv('0002')).toThrow(/terpotong/i);
		expect(() => parseTlv('XX01')).toThrow(/Tag TLV tidak valid/i);
	});
});

describe('validateQris', () => {
	it('menerima payload statis sintetis yang valid', () => {
		const result = validateQris(STATIC_PAYLOAD);
		expect(result).toEqual({ valid: true, errors: [] });
	});

	it('mendeteksi CRC yang salah', () => {
		const broken = `${STATIC_PAYLOAD.slice(0, -4)}0000`;
		const result = validateQris(broken);
		expect(result.valid).toBe(false);
		expect(result.errors.join(' ')).toMatch(/CRC tidak cocok/i);
	});

	it('menolak string kosong dan string yang bukan QRIS', () => {
		expect(validateQris('').valid).toBe(false);
		expect(validateQris('1234567890123456789012345').valid).toBe(false);
	});
});

describe('convertToDynamic', () => {
	it('mengubah tag 01 menjadi 12, menambah tag 54, dan CRC valid', () => {
		const amount = 25037;
		const dynamicPayload = convertToDynamic(STATIC_PAYLOAD, amount);

		const parsed = parseQris(dynamicPayload);
		expect(parsed.method).toBe('dynamic');
		expect(parsed.amount).toBe(String(amount));
		expect(parsed.raw.find((element) => element.tag === '01')?.value).toBe('12');
		expect(validateQris(dynamicPayload).valid).toBe(true);
		expect(dynamicPayload.endsWith(calculateCrc16(dynamicPayload.slice(0, -4)))).toBe(true);
	});

	it('menyisipkan tag 54 tepat sebelum tag 58 dan membuang tag 55/56/57', () => {
		const withFee = withCrc(
			tlv('00', '01') +
				tlv('01', '11') +
				tlv('26', tlv('00', 'ID.CO.EXAMPLE.WWW')) +
				tlv('52', '5812') +
				tlv('53', '360') +
				tlv('55', '02') +
				tlv('56', '1000') +
				tlv('58', 'ID') +
				tlv('59', 'KOPERASI TWOSRA') +
				tlv('60', 'JAKARTA')
		);
		const converted = convertToDynamic(withFee, 15000);
		const tags = parseTlv(converted).map((element) => element.tag);
		expect(tags).not.toContain('55');
		expect(tags).not.toContain('56');
		expect(tags.indexOf('54')).toBe(tags.indexOf('58') - 1);
		expect(validateQris(converted).valid).toBe(true);
	});

	it('menolak payload yang sudah dinamis', () => {
		const dynamicPayload = convertToDynamic(STATIC_PAYLOAD, 10000);
		expect(() => convertToDynamic(dynamicPayload, 20000)).toThrow(/sudah dinamis/i);

		const staticWithAmount = withCrc(
			tlv('00', '01') +
				tlv('01', '11') +
				tlv('26', tlv('00', 'ID.CO.EXAMPLE.WWW')) +
				tlv('52', '5812') +
				tlv('53', '360') +
				tlv('54', '5000') +
				tlv('58', 'ID') +
				tlv('59', 'KOPERASI TWOSRA') +
				tlv('60', 'JAKARTA')
		);
		expect(() => convertToDynamic(staticWithAmount, 10000)).toThrow(/sudah dinamis/i);
	});

	it('menolak payload rusak dan nominal tidak valid', () => {
		expect(() => convertToDynamic(`${STATIC_PAYLOAD.slice(0, -4)}0000`, 10000)).toThrow(/tidak valid/i);
		expect(() => convertToDynamic(STATIC_PAYLOAD, 0)).toThrow(/positif/i);
		expect(() => convertToDynamic(STATIC_PAYLOAD, 10.5)).toThrow(/positif/i);
		expect(() => convertToDynamic(STATIC_PAYLOAD, -1)).toThrow(/positif/i);
	});
});

describe('serializeTlv', () => {
	it('menghitung ulang panjang dari nilai, bukan panjang lama', () => {
		expect(serializeTlv([makeTlv('54', '25000')])).toBe('540525000');
		expect(serializeTlv([makeTlv('00', '01'), makeTlv('01', '12')])).toBe('000201010212');
	});
});

describe('renderQrSvg', () => {
	it('mengembalikan markup SVG mandiri dengan viewBox', () => {
		const svg = renderQrSvg(STATIC_PAYLOAD);
		expect(svg).toContain('<svg');
		expect(svg).toContain('viewBox');
		expect(svg).toContain('</svg>');
		expect(svg.startsWith('<?xml')).toBe(false);
	});

	it('menghormati warna modul gelap kustom', () => {
		const svg = renderQrSvg(STATIC_PAYLOAD, { dark: '#0f172a', cellSize: 2, margin: 2 });
		expect(svg).toContain('fill="#0f172a"');
	});

	it('melempar error untuk teks kosong', () => {
		expect(() => renderQrSvg('')).toThrow(/tidak boleh kosong/i);
		expect(() => renderQrSvg('   ')).toThrow(/tidak boleh kosong/i);
	});
});
