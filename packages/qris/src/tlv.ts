import type { Tlv } from './types';

/** Panjang maksimum nilai satu elemen TLV menurut EMVCo (2 digit desimal). */
const MAX_TLV_VALUE_LENGTH = 99;

/** Buat elemen TLV baru; panjang dihitung dari panjang nilai. */
export function makeTlv(tag: string, value: string): Tlv {
	return { tag, name: '', length: value.length, value };
}

/** Cari elemen berdasarkan tag pada level teratas. */
export function findTlv(elements: readonly Tlv[], tag: string): Tlv | undefined {
	return elements.find((element) => element.tag === tag);
}

/** Apakah payload memiliki tag tertentu pada level teratas. */
export function hasTlvTag(elements: readonly Tlv[], tag: string): boolean {
	return findTlv(elements, tag) !== undefined;
}

/**
 * Serialisasi ulang daftar TLV menjadi string QRIS tanpa tag 63 (CRC).
 * Panjang setiap elemen dihitung ulang dari nilai aslinya agar tidak pernah
 * memakai panjang lama yang sudah tidak sesuai.
 */
export function serializeTlv(elements: readonly Tlv[]): string {
	let output = '';
	for (const element of elements) {
		const value = element.children ? serializeTlv(element.children) : element.value;
		if (value.length > MAX_TLV_VALUE_LENGTH) {
			throw new Error(`Panjang nilai tag ${element.tag} melebihi ${MAX_TLV_VALUE_LENGTH} karakter`);
		}
		output += `${element.tag}${String(value.length).padStart(2, '0')}${value}`;
	}
	return output;
}
