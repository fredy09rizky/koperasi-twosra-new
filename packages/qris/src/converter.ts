import { calculateCrc16 } from './crc16';
import { parseTlv } from './parser';
import { hasTlvTag, makeTlv, serializeTlv } from './tlv';
import type { Tlv } from './types';
import { validateQris } from './validator';

/** Tag yang tidak boleh ada di QRIS statis / harus dibuang lalu disusun ulang. */
const REMOVED_TAGS = new Set(['54', '55', '56', '57', '63']);

const MAX_AMOUNT = 9_999_999_999;

function assertAmount(amount: number): void {
	if (!Number.isSafeInteger(amount) || amount <= 0) {
		throw new Error('Nominal QRIS harus bilangan bulat positif');
	}
	if (amount > MAX_AMOUNT) {
		throw new Error('Nominal QRIS melebihi batas yang didukung');
	}
}

function assertStatic(elements: readonly Tlv[]): void {
	const method = elements.find((element) => element.tag === '01');
	if (method?.value === '12' || hasTlvTag(elements, '54')) {
		throw new Error(
			'String QRIS ini sudah dinamis (memiliki nominal tetap). Gunakan string QRIS statis dari merchant.'
		);
	}
}

/**
 * Ubah payload QRIS statis menjadi QRIS dinamis dengan nominal tertentu.
 *
 * Langkah:
 * 1. Validasi struktur + CRC (payload rusak tidak boleh dikonversi).
 * 2. Tolak payload yang sudah dinamis (tag 01 = "12" atau ada tag 54).
 * 3. Set tag 01 = "12", buang tag 54/55/56/57/63 lama.
 * 4. Sisipkan tag 54 (nominal) tepat sebelum tag 58 (Country Code).
 * 5. Hitung ulang CRC16 dan tambahkan tag 63.
 */
export function convertToDynamic(qrisString: string, amount: number): string {
	assertAmount(amount);

	const trimmed = String(qrisString ?? '').trim();
	const validation = validateQris(trimmed);
	if (!validation.valid) {
		throw new Error(`String QRIS tidak valid: ${validation.errors.join('; ')}`);
	}

	const elements = parseTlv(trimmed);
	assertStatic(elements);

	const result: Tlv[] = [];
	let amountInserted = false;
	let methodInserted = false;

	for (const element of elements) {
		if (REMOVED_TAGS.has(element.tag)) continue;

		if (element.tag === '01') {
			result.push(makeTlv('01', '12'));
			methodInserted = true;
			continue;
		}

		if (element.tag === '58' && !amountInserted) {
			result.push(makeTlv('54', String(amount)));
			amountInserted = true;
		}

		result.push(element);
	}

	if (!methodInserted) {
		// Payload statis boleh tidak memiliki tag 01; sisipkan setelah tag 00.
		const formatIndex = result.findIndex((element) => element.tag === '00');
		result.splice(formatIndex + 1, 0, makeTlv('01', '12'));
	}
	if (!amountInserted) {
		throw new Error('String QRIS tidak memiliki tag 58 (Country Code)');
	}

	const withoutCrc = serializeTlv(result);
	const crcInput = `${withoutCrc}6304`;
	return `${crcInput}${calculateCrc16(crcInput)}`;
}
