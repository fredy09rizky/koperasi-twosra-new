/**
 * Utilitas kelas nama: gabungkan kelas Tailwind + kondisi.
 * Dipakai semua komponen UI agar varian konsisten.
 */
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
	return twMerge(clsx(inputs));
}
