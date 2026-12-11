import { MIME_EXTENSIONS, type ProofMimeType } from '@koperasi/shared';

export type DetectedImage = {
	mime: ProofMimeType;
	ext: string;
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWithBytes(bytes: Uint8Array, signature: readonly number[]): boolean {
	if (bytes.length < signature.length) return false;
	return signature.every((value, index) => bytes[index] === value);
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
	if (bytes.length < offset + text.length) return false;
	for (let index = 0; index < text.length; index += 1) {
		if (bytes[offset + index] !== text.charCodeAt(index)) return false;
	}
	return true;
}

/**
 * Deteksi tipe gambar dari magic bytes.
 * Hanya jpeg/png/webp yang dikenali; selain itu `null`.
 */
export function detectImageType(bytes: Uint8Array): DetectedImage | null {
	if (bytes.length < 12) return null;

	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return { mime: 'image/jpeg', ext: MIME_EXTENSIONS['image/jpeg'] ?? 'jpg' };
	}
	if (startsWithBytes(bytes, PNG_SIGNATURE)) {
		return { mime: 'image/png', ext: MIME_EXTENSIONS['image/png'] ?? 'png' };
	}
	// WebP: "RIFF" <4 byte ukuran> "WEBP"
	if (asciiAt(bytes, 0, 'RIFF') && asciiAt(bytes, 8, 'WEBP')) {
		return { mime: 'image/webp', ext: MIME_EXTENSIONS['image/webp'] ?? 'webp' };
	}
	return null;
}

/** Apakah magic bytes cocok dengan MIME yang diklaim klien. */
export function matchesDeclaredMime(bytes: Uint8Array, declaredMime: string): boolean {
	const detected = detectImageType(bytes);
	if (!detected) return false;
	return detected.mime === declaredMime.trim().toLowerCase();
}
