import { LIMITS } from '@koperasi/shared';

/** Satu baris harga yang sudah dinormalisasi dari DB (bukan dari browser). */
export type PricedLine = {
	code: string;
	unitPrice: number;
	quantity: number;
};

export function computeLineTotal(unitPrice: number, quantity: number): number {
	return unitPrice * quantity;
}

export function computeSubtotal(lines: readonly PricedLine[]): number {
	return lines.reduce((total, line) => total + computeLineTotal(line.unitPrice, line.quantity), 0);
}

export function computeTotal(subtotal: number, uniqueCode: number): number {
	return subtotal + uniqueCode;
}

/** Subtotal minimum pesanan (sebelum kode unik). */
export function isBelowMinimumOrder(subtotal: number): boolean {
	return subtotal < LIMITS.MIN_ORDER_TOTAL;
}
