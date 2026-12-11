import { findTlv } from './tlv';
import type { MerchantAccountInfo, QrisData, Tlv } from './types';

/** Nama tag EMVCo/QRIS yang dikenal (untuk tampilan & debugging). */
const TAG_NAMES: Record<string, string> = {
	'00': 'Payload Format Indicator',
	'01': 'Point of Initiation Method',
	'52': 'Merchant Category Code',
	'53': 'Transaction Currency',
	'54': 'Transaction Amount',
	'55': 'Tip or Convenience Indicator',
	'56': 'Value of Convenience Fee (Fixed)',
	'57': 'Value of Convenience Fee (Percentage)',
	'58': 'Country Code',
	'59': 'Merchant Name',
	'60': 'Merchant City',
	'61': 'Postal Code',
	'62': 'Additional Data Field',
	'63': 'CRC'
};

/** Tag yang nilainya berisi TLV bersarang. */
function isNestedTag(tag: string): boolean {
	const numeric = Number(tag);
	if (tag === '62') return true;
	return Number.isInteger(numeric) && numeric >= 26 && numeric <= 51;
}

function tagName(tag: string): string {
	return TAG_NAMES[tag] ?? `Unknown (${tag})`;
}

/**
 * Parse string TLV menjadi daftar elemen. Bersifat strict: bila struktur
 * terpotong atau panjang tidak valid, dilempar Error agar pemanggil tidak
 * memperlakukan payload rusak sebagai payload sah.
 */
export function parseTlv(data: string): Tlv[] {
	const elements: Tlv[] = [];
	let position = 0;

	while (position < data.length) {
		if (position + 4 > data.length) {
			throw new Error(`Struktur TLV terpotong pada posisi ${position}`);
		}
		const tag = data.slice(position, position + 2);
		if (!/^\d{2}$/.test(tag)) {
			throw new Error(`Tag TLV tidak valid: "${tag}"`);
		}
		const lengthText = data.slice(position + 2, position + 4);
		if (!/^\d{2}$/.test(lengthText)) {
			throw new Error(`Panjang TLV tidak valid untuk tag ${tag}`);
		}
		const length = Number(lengthText);
		const valueStart = position + 4;
		const valueEnd = valueStart + length;
		if (valueEnd > data.length) {
			throw new Error(`Nilai tag ${tag} terpotong (butuh ${length} karakter)`);
		}

		const element: Tlv = {
			tag,
			name: tagName(tag),
			length,
			value: data.slice(valueStart, valueEnd)
		};
		if (isNestedTag(tag)) {
			element.children = parseTlv(element.value);
		}
		elements.push(element);
		position = valueEnd;
	}

	return elements;
}

/** Ambil nilai tag level teratas, atau undefined bila tidak ada. */
function topValue(elements: readonly Tlv[], tag: string): string | undefined {
	return findTlv(elements, tag)?.value;
}

function mapMerchantAccounts(elements: readonly Tlv[]): MerchantAccountInfo[] {
	return elements
		.filter((element) => {
			const numeric = Number(element.tag);
			return numeric >= 26 && numeric <= 51;
		})
		.map((element) => {
			const children = element.children ?? [];
			const childValue = (childTag: string) => findTlv(children, childTag)?.value;
			return {
				tag: element.tag,
				globallyUniqueId: childValue('00') ?? '',
				merchantId: childValue('01') ?? childValue('02'),
				merchantCriteria: childValue('03'),
				fields: children
			};
		});
}

function tipIndicatorOf(value: string | undefined): QrisData['tipIndicator'] {
	if (value === '01') return 'prompt';
	if (value === '02') return 'fixed';
	if (value === '03') return 'percentage';
	return undefined;
}

/**
 * Parse payload QRIS menjadi struktur yang mudah dipakai (nama merchant,
 * kota, metode statis/dinamis, CRC, dan seluruh elemen mentah).
 */
export function parseQris(qrisString: string): QrisData {
	const trimmed = qrisString.trim();
	const raw = parseTlv(trimmed);
	const methodValue = topValue(raw, '01');

	return {
		version: topValue(raw, '00') ?? '01',
		method: methodValue === '12' ? 'dynamic' : 'static',
		merchantAccountInfo: mapMerchantAccounts(raw),
		merchantCategoryCode: topValue(raw, '52') ?? '',
		currency: topValue(raw, '53') ?? '360',
		amount: topValue(raw, '54'),
		tipIndicator: tipIndicatorOf(topValue(raw, '55')),
		tipFixed: topValue(raw, '56'),
		tipPercentage: topValue(raw, '57'),
		countryCode: topValue(raw, '58') ?? 'ID',
		merchantName: topValue(raw, '59') ?? '',
		merchantCity: topValue(raw, '60') ?? '',
		postalCode: topValue(raw, '61') ?? '',
		additionalData: findTlv(raw, '62')?.children,
		crc: topValue(raw, '63') ?? '',
		raw
	};
}
