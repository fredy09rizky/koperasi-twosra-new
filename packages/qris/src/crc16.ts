/**
 * CRC16-CCITT-FALSE untuk QRIS/EMVCo.
 * Polinomial 0x1021, init 0xFFFF, tanpa refleksi, XOR akhir 0x0000.
 * Hasil dikembalikan sebagai 4 karakter heksadesimal huruf besar.
 */
export function calculateCrc16(input: string): string {
	let crc = 0xffff;

	for (let i = 0; i < input.length; i += 1) {
		crc ^= input.charCodeAt(i) << 8;
		for (let bit = 0; bit < 8; bit += 1) {
			crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
		}
	}

	return crc.toString(16).toUpperCase().padStart(4, '0');
}
