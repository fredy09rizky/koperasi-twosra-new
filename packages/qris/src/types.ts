/**
 * Tipe data modul QRIS dinamis.
 * Struktur mengikuti EMVCo QR Code Specification (yang dipakai QRIS Bank Indonesia).
 */

/** Satu elemen TLV (Tag-Length-Value) dari payload QRIS. */
export interface Tlv {
	tag: string;
	name: string;
	length: number;
	value: string;
	/** Sub-elemen untuk tag bersarang (26..51 dan 62). */
	children?: Tlv[];
}

export interface MerchantAccountInfo {
	tag: string;
	globallyUniqueId: string;
	merchantId?: string;
	merchantCriteria?: string;
	fields: Tlv[];
}

export interface QrisData {
	version: string;
	method: 'static' | 'dynamic';
	merchantAccountInfo: MerchantAccountInfo[];
	merchantCategoryCode: string;
	currency: string;
	amount?: string;
	tipIndicator?: 'prompt' | 'fixed' | 'percentage';
	tipFixed?: string;
	tipPercentage?: string;
	countryCode: string;
	merchantName: string;
	merchantCity: string;
	postalCode: string;
	additionalData?: Tlv[];
	crc: string;
	raw: Tlv[];
}

export interface ValidationResult {
	valid: boolean;
	errors: string[];
}

export interface RenderQrOptions {
	/** Ukuran tiap modul dalam piksel SVG. Default 4. */
	cellSize?: number;
	/** Margin (quiet zone) dalam modul. Default 4. */
	margin?: number;
	/** Warna modul gelap. Default "#000000". */
	dark?: string;
	/** Warna latar. Default "#ffffff". */
	light?: string;
	/** Tingkat koreksi error QR. Default "M". */
	errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
}
