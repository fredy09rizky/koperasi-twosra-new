import { calculateCrc16 } from './crc16';
import { parseTlv } from './parser';
import type { Tlv, ValidationResult } from './types';

const REQUIRED_TAGS: readonly { tag: string; label: string }[] = [
	{ tag: '00', label: 'Payload Format Indicator' },
	{ tag: '52', label: 'Merchant Category Code' },
	{ tag: '53', label: 'Transaction Currency' },
	{ tag: '58', label: 'Country Code' },
	{ tag: '59', label: 'Merchant Name' },
	{ tag: '60', label: 'Merchant City' },
	{ tag: '63', label: 'CRC' }
];

/**
 * Validasi struktur + CRC payload QRIS.
 * Fungsi ini tidak pernah melempar error; semua masalah dikumpulkan di `errors`.
 */
export function validateQris(qrisString: string): ValidationResult {
	const errors: string[] = [];
	const trimmed = String(qrisString ?? '').trim();

	if (trimmed.length === 0) {
		return { valid: false, errors: ['String QRIS kosong'] };
	}
	if (!trimmed.startsWith('000201')) {
		errors.push('String QRIS harus diawali "000201" (Payload Format Indicator)');
	}
	if (trimmed.length < 20) {
		errors.push('String QRIS terlalu pendek');
		return { valid: false, errors };
	}

	const declaredCrc = trimmed.slice(-4).toUpperCase();
	const calculatedCrc = calculateCrc16(trimmed.slice(0, -4));
	if (declaredCrc !== calculatedCrc) {
		errors.push(`CRC tidak cocok: seharusnya ${calculatedCrc}, terbaca ${declaredCrc}`);
	}

	let elements: Tlv[];
	try {
		elements = parseTlv(trimmed);
	} catch (error) {
		errors.push(error instanceof Error ? error.message : 'Struktur TLV tidak dapat dibaca');
		return { valid: false, errors };
	}
	if (elements.length === 0) {
		errors.push('Tidak ada elemen TLV yang terbaca');
		return { valid: false, errors };
	}

	const tags = new Set(elements.map((element) => element.tag));
	for (const required of REQUIRED_TAGS) {
		if (!tags.has(required.tag)) {
			errors.push(`Tag wajib ${required.tag} (${required.label}) tidak ditemukan`);
		}
	}

	const method = elements.find((element) => element.tag === '01');
	if (method && method.value !== '11' && method.value !== '12') {
		errors.push(`Point of Initiation Method tidak valid: "${method.value}" (harus "11" atau "12")`);
	}

	const hasMerchantAccount = elements.some((element) => {
		const numeric = Number(element.tag);
		return numeric >= 26 && numeric <= 51;
	});
	if (!hasMerchantAccount) {
		errors.push('Merchant Account Information (tag 26-51) tidak ditemukan');
	}

	return { valid: errors.length === 0, errors };
}
